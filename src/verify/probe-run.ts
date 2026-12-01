// Probes first, model second. For every criterion, run the probes whose keywords
// match it (no model, replay-confirmed). A criterion a probe refutes is done and
// costs zero tokens. The rest, those with no matching probe and those the probes
// could not refute, go to the model, unless --probes-only.

import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseProof, type Criterion } from '../proof.js';
import { prepareAuth } from './auth.js';
import { criteriaHash } from './ledger.js';
import { producedStamp } from '../evidence.js';
import type { ModelClient } from './model.js';
import { matchProbes, probeById, runProbe, type ProbeId, type ProbeResult } from './probes.js';
import { timedOutResult, verifyOne, type VerifyOptions, type VerifyRun } from './run.js';
import { hasActors, matchSequences, runTwoActors, sequenceById, wantsIsolation } from './sequences.js';
import { attachVariants } from './variants.js';
import { deadlineExceeded, sameIdentityWarning, sanitizeBaseUrl } from './safety.js';
import type { ReproFile, ResultFinding, VerifyFile, VerifyResult } from './types.js';

export interface ProbeVerifyOptions extends Omit<VerifyOptions, 'model'> {
  /** 'first' runs probes, then the model for what is left. 'only' never calls a model. */
  mode: 'first' | 'only';
  /** The model, or a function that makes it when first needed, so a missing key matters only if some criterion reaches the model. */
  model?: ModelClient | (() => ModelClient | Promise<ModelClient>);
  /**
   * How many criteria run at once (1 to 8, default 1). Results, files and the
   * log are in criterion order whatever the value; probes are shared (each runs
   * once) and the model is made once.
   */
  concurrency?: number;
  /** Test hook: stands in for the browser-driving steps. */
  deps?: { runProbe?: typeof runProbe; verifyOne?: typeof verifyOne };
  /** Warnings (stderr by default), e.g. both actors sharing one identity. */
  warn?: (line: string) => void;
}

export const MAX_CONCURRENCY = 8;

/** Clamps a requested concurrency to a whole number from 1 to MAX_CONCURRENCY. */
export function clampConcurrency(n: number | undefined): number {
  if (n === undefined || !Number.isFinite(n)) return 1;
  return Math.min(MAX_CONCURRENCY, Math.max(1, Math.floor(n)));
}

/** Runs `fn` over `items` with at most `limit` in flight; results keep the order of `items`. The first rejection stops new work and is rethrown. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  let failed: { error: unknown } | undefined;
  const worker = async (): Promise<void> => {
    while (!failed && next < items.length) {
      const i = next++;
      try {
        out[i] = await fn(items[i]!, i);
      } catch (error) {
        failed ??= { error };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(clampConcurrency(limit), items.length) }, worker));
  if (failed) throw failed.error;
  return out;
}

export interface ProbeStats {
  criteria: number;
  /** Refuted by a probe, with no model. */
  refutedByProbes: number;
  /** Criteria no probe's keywords matched. */
  noMatchingProbe: number;
  /** Criteria that had matching probes but survived them. */
  survivedProbes: number;
  /** Criteria the model ran on. */
  modelUsed: number;
}

export interface ProbeVerifyOutcome {
  runs: VerifyRun[];
  stats: ProbeStats;
  /** Set when a criterion needed the model and none could be made (no key). */
  modelError?: string;
}

const slash = (p: string): string => p.replace(/\\/g, '/');

/** "probes covered 4/6 criteria; model used for 2" (and why). */
export function savingsLine(s: ProbeStats, mode: 'first' | 'only'): string {
  const rest = `${s.noMatchingProbe} had no matching probe, ${s.survivedProbes} survived their probes`;
  if (mode === 'only') return `probes-only: probes refuted ${s.refutedByProbes}/${s.criteria} criteria with 0 model tokens (${rest}); no model was run`;
  return `probes covered ${s.refutedByProbes}/${s.criteria} criteria with 0 model tokens; model used for ${s.modelUsed} (${rest})`;
}

const counts = (f: ResultFinding): boolean => f.confirmed && !f.downgraded;

async function proofFiles(dir: string, issue?: string): Promise<string[]> {
  return (await readdir(dir)).filter((f) => f.endsWith('.md') && !f.startsWith('ledger-') && (!issue || f === `${issue}.md`));
}

export async function verifyWithProbes(o: ProbeVerifyOptions): Promise<ProbeVerifyOutcome> {
  const dir = o.dir ?? '.okproof';
  const prepared = await prepareAuth(o);
  const preparedB = o.authB ? await prepareAuth(o.authB) : undefined;
  const clock = o.now ?? Date.now;
  const started = clock();
  let warnedIdentity = false;
  const doRunProbe = o.deps?.runProbe ?? runProbe;
  const doVerifyOne = o.deps?.verifyOne ?? verifyOne;
  const limit = clampConcurrency(o.concurrency);
  // One promise per probe: criteria that need the same probe wait for the one run instead of repeating it.
  const cache = new Map<string, Promise<ProbeResult>>();
  // Plain counters. Each is bumped synchronously (no await between read and write), so parallel criteria cannot lose an update.
  const stats: ProbeStats = { criteria: 0, refutedByProbes: 0, noMatchingProbe: 0, survivedProbes: 0, modelUsed: 0 };
  const runs: VerifyRun[] = [];
  let modelError: string | undefined;

  // The model is made at most once, the first time a criterion needs it, and every criterion shares that promise.
  let modelPromise: Promise<ModelClient | undefined> | undefined;
  const getModel = (): Promise<ModelClient | undefined> => {
    modelPromise ??= (async () => {
      if (!o.model) return undefined;
      try {
        return typeof o.model === 'function' ? await o.model() : o.model;
      } catch (e) {
        modelError = (e as Error).message;
        return undefined;
      }
    })();
    return modelPromise;
  };

  for (const f of await proofFiles(dir, o.issue)) {
    const proof = parseProof(await readFile(join(dir, f), 'utf8'));
    // Log lines. With one worker they go out at once; with several they are held per criterion and
    // released in criterion order, so the log reads the same however the work interleaves.
    const buffers: string[][] = proof.criteria.map(() => []);
    let flushed = 0;
    const done = new Set<number>();
    const flush = (): void => {
      while (done.has(flushed)) {
        for (const l of buffers[flushed]!) o.log?.(l);
        flushed++;
      }
    };
    const logFor = (i: number) => (line: string): void => {
      if (limit === 1) o.log?.(line);
      else buffers[i]!.push(line);
    };
    // The first criterion (in order) that needs a probe nobody has run owns its log lines.
    const keyOf = (id: ProbeId, isolated: boolean): string => `${id}${isolated ? ':isolated' : ''}`;
    const owner = new Map<string, number>();
    const matches = proof.criteria.map((c, i) => {
      const m: { id: ProbeId }[] = [...matchProbes(c.text), ...(o.sequences ? matchSequences(c.text).map((id) => ({ id })) : [])];
      for (const p of m) {
        const k = keyOf(p.id, wantsIsolation(c.text));
        if (!cache.has(k) && !owner.has(k)) owner.set(k, i);
      }
      return m;
    });

    const probeResult = (id: ProbeId, isolated: boolean, fallbackLog: (l: string) => void): Promise<ProbeResult> => {
      const key = keyOf(id, isolated);
      let hit = cache.get(key);
      if (!hit) {
        const log = owner.has(key) ? logFor(owner.get(key)!) : fallbackLog;
        hit = (async () => {
          log(`probe ${id}`);
          const probeOpts = {
            baseUrl: o.baseUrl,
            chrome: o.chrome,
            auth: prepared,
            authB: preparedB,
            waitUntil: o.waitUntil,
            screenshotDir: join(dir, 'screenshots'),
            strictDetectors: o.strictDetectors,
          };
          if (id === 'two-actors' && !warnedIdentity) {
            warnedIdentity = true;
            const w = sameIdentityWarning(o, o.authB);
            if (w) (o.warn ?? ((l: string) => console.error(l)))(w);
          }
          const r = id === 'two-actors' ? await runTwoActors({ ...probeOpts, isolated }) : await doRunProbe((probeById(id) ?? sequenceById(id))!, probeOpts);
          const confirmed = r.findings.filter(counts).length;
          log(`  ${r.error ? `error: ${r.error}` : !r.applicable ? `not applicable${r.note ? ` (${r.note})` : ''}` : confirmed > 0 ? `${confirmed} confirmed finding${confirmed > 1 ? 's' : ''}` : r.findings.length > 0 ? 'unconfirmed or minor findings only' : 'clean'}`);
          return r;
        })();
        cache.set(key, hit);
      }
      return hit;
    };

    const results = await mapLimit(proof.criteria, limit, async (c, i): Promise<VerifyResult> => {
      const log = logFor(i);
      try {
        stats.criteria++;
        if (deadlineExceeded(started, clock(), o.timeoutSeconds)) {
          log(`criterion ${c.id}: not started (overall timeout of ${o.timeoutSeconds}s reached)`);
          return timedOutResult(c, o.timeoutSeconds!);
        }
        log(`criterion ${c.id} ${c.text}`);
        const matched = matches[i]!;
        const probeResults: ProbeResult[] = [];
        for (const p of matched) probeResults.push(await probeResult(p.id, wantsIsolation(c.text), log));
        const refuting = probeResults.filter((r) => r.refuted);
        if (refuting.length > 0) {
          stats.refutedByProbes++;
          const r = await refutedResult(c, refuting, dir, o.baseUrl, o.variants ? { chrome: o.chrome, waitUntil: o.waitUntil, auth: prepared } : undefined);
          log(`  refuted by probes (0 tokens)`);
          return r;
        }
        if (matched.length === 0) stats.noMatchingProbe++;
        else stats.survivedProbes++;
        if (o.mode === 'only') return unrefutedResult(c, probeResults, matched.length === 0 ? 'no-probe' : 'probes-clean');
        const m = await getModel();
        if (!m) return { ...unrefutedResult(c, probeResults, 'no-model'), error: modelError ?? 'No model was given, so this criterion could not be tried by the agent.' };
        stats.modelUsed++;
        log(`  model: ${matched.length === 0 ? 'no matching probe' : 'survived its probes'}`);
        const r = await doVerifyOne(c, { ...o, model: m, dir, prepared });
        return { ...r, probes: matched.map((p) => p.id) };
      } finally {
        done.add(i);
        flush();
      }
    });
    const file = join(dir, `verify-${proof.issue}.json`);
    const body: VerifyFile = { issue: proof.issue, title: proof.title, baseUrl: sanitizeBaseUrl(o.baseUrl).stored, criteriaHash: criteriaHash(proof), produced: producedStamp(), results };
    await writeFile(file, JSON.stringify(body, null, 2));
    runs.push({ issue: proof.issue, file: slash(file), results });
  }
  return { runs, stats, ...(modelError ? { modelError } : {}) };
}

function unrefutedResult(c: Criterion, probes: ProbeResult[], outcome: 'no-probe' | 'probes-clean' | 'no-model'): VerifyResult {
  const findings = probes.flatMap((p) => p.findings).map((f) => ({ ...f }));
  const names = probes.map((p) => p.id);
  const summary =
    outcome === 'no-probe'
      ? 'No probe applies to this criterion; it needs the model.'
      : `Probes ran (${names.join(', ')}) and could not refute it; ${probes.some((p) => p.applicable) ? 'that does not show it holds' : 'none had anything to act on in this app'}.`;
  return {
    criterionId: c.id,
    criterion: c.text,
    verdict: 'inconclusive',
    outcome,
    summary,
    findings,
    actions: [],
    screenshots: [],
    steps: 0,
    usage: { input: 0, output: 0 },
    probes: names,
  };
}

async function refutedResult(c: Criterion, refuting: ProbeResult[], dir: string, baseUrl: string, variants?: { chrome?: string; waitUntil?: VerifyOptions['waitUntil']; auth?: Awaited<ReturnType<typeof prepareAuth>> }): Promise<VerifyResult> {
  const all: ResultFinding[] = refuting.flatMap((p) => p.findings);
  const ordered = [...refuting].sort((a, b) => Math.max(...b.findings.filter(counts).map((f) => f.severity)) - Math.max(...a.findings.filter(counts).map((f) => f.severity)));
  let repro: string | undefined;
  await mkdir(join(dir, 'repro'), { recursive: true });
  for (let i = 0; i < ordered.length; i++) {
    const p = ordered[i]!;
    const hits = p.findings.filter(counts);
    const titles = new Set(hits.map((f) => f.title));
    const file: ReproFile = {
      version: 1,
      criterionId: c.id,
      baseUrl: sanitizeBaseUrl(baseUrl).stored,
      actions: p.actions,
      violations: p.violations.filter((v) => titles.has(v.title)).map(({ title, expected, actual, assertIndex }) => ({ title, expected, actual, assertIndex })),
      detectors: hits.filter((f) => f.kind !== 'violation').map((f) => ({ kind: f.kind, title: f.title })),
    };
    const path = join(dir, 'repro', i === 0 ? `${c.id}.json` : `${c.id}~${p.id}.json`);
    await writeFile(path, JSON.stringify(file, null, 2));
    if (variants && !hasActors(file.actions)) await attachVariants(path, file, { baseUrl, ...variants });
    if (i === 0) repro = slash(path);
  }
  const top = ordered[0]!;
  const topFinding = top.findings.filter(counts).sort((a, b) => b.severity - a.severity)[0]!;
  return {
    criterionId: c.id,
    criterion: c.text,
    verdict: 'refuted',
    outcome: 'probes',
    summary: `Refuted by the ${top.id} probe with no model: ${topFinding.title}.`,
    findings: all,
    actions: top.actions,
    screenshots: [...new Set(ordered.flatMap((p) => p.screenshots))],
    repro,
    steps: top.actions.length,
    usage: { input: 0, output: 0 },
    probes: ordered.map((p) => p.id),
  };
}

