// Orchestration: for each criterion run the agent, replay its findings with no
// model, and write the evidence. Only what replays counts as confirmed.

import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { parseProof, type Criterion } from '../proof.js';
import { Browser, type WaitUntil } from '../driver/index.js';
import { verifyCriterion, type AgentResult } from './agent.js';
import { attributeFinding } from './attribution.js';
import { prepareAuth, type AuthOptions, type PreparedAuth } from './auth.js';
import { findingKey, REFUTE_SEVERITY } from './detectors.js';
import { criteriaHash } from './ledger.js';
import { producedStamp } from '../evidence.js';
import type { ModelClient } from './model.js';
import { replay, type ReplayResult } from './replay.js';
import { deadlineExceeded, sameIdentityWarning, sanitizeBaseUrl, validateBaseUrl } from './safety.js';
import { parseRepro } from './schema.js';
import { matchProbes } from './probes.js';
import { attachVariants, narrowFix, runVariants, variantSummary } from './variants.js';
import { replayWithActors, hasActors } from './sequences.js';
import type { ReproFile, ResultFinding, VerifyFile, VerifyResult } from './types.js';

export interface VerifyOptions extends AuthOptions {
  /** Folder holding proof files. Default ".okproof". */
  dir?: string;
  /** Only this issue's proof file. */
  issue?: string;
  baseUrl: string;
  model: ModelClient;
  /** Path to a Chrome/Chromium/Edge binary. Default: auto-detect. */
  chrome?: string;
  /** What page loads wait for. Default 'load'. */
  waitUntil?: WaitUntil;
  maxSteps?: number;
  budgetTokens?: number;
  checkLinks?: boolean;
  /** Count every detector finding against the criterion, wherever it came from (the 0.1.0 behaviour). */
  strictDetectors?: boolean;
  /** A finding counts only when `need` of `of` fresh replays show it (default 1 of 1). */
  confirm?: Confirm;
  /** Criteria tried at once by verify() (the model-only path). Default 1. */
  concurrency?: number;
  /** Run the root-cause variants of every confirmed repro (library default off; the CLI turns it on). */
  variants?: boolean;
  /** Run the sequence checks (n-records, two-actors, in-app-navigation) for criteria whose words match (library default off; the CLI turns it on). */
  sequences?: boolean;
  /** Set by verify() so every criterion shares one validated auth setup. */
  prepared?: PreparedAuth;
  /** A separate identity for the second actor of the two-actors check (default: the same as the first). */
  authB?: AuthOptions;
  /** Stop starting new criteria after this many seconds in all (0 or absent: no limit). Criteria not started are inconclusive. */
  timeoutSeconds?: number;
  /** Clock for the overall timeout, in milliseconds (tests inject one). */
  now?: () => number;
  /** Progress lines. */
  log?: (line: string) => void;
}

export interface Confirm {
  need: number;
  of: number;
}

export const DEFAULT_CONFIRM: Confirm = { need: 1, of: 1 };

/** Parses "2of3" (or "2/3"). Throws a plain message otherwise. */
export function parseConfirm(text: string): Confirm {
  const m = /^([1-9])(?:of|\/)([1-9])$/.exec(text.trim().toLowerCase());
  const need = m ? Number(m[1]) : 0;
  const of = m ? Number(m[2]) : 0;
  if (!m || need > of) throw new Error(`--confirm needs N of M such as 2of3, with 1 <= N <= M <= 9, got "${text}". The default is 1of1.`);
  return { need, of };
}

/** Runs `fn` over `items` with at most `limit` in flight; results keep the input order. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    for (;;) {
      const i = next++;
      if (i >= items.length) return;
      out[i] = await fn(items[i]!, i);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker));
  return out;
}

export interface VerifyRun {
  issue: string;
  file: string;
  results: VerifyResult[];
}

const slash = (p: string): string => p.replace(/\\/g, '/');

async function proofFiles(dir: string, issue?: string): Promise<string[]> {
  return (await readdir(dir)).filter((f) => f.endsWith('.md') && !f.startsWith('ledger-') && (!issue || f === `${issue}.md`));
}

/** Replays actions in a fresh browser, so cookies and storage from the agent run cannot leak in. */
export async function freshReplay(
  actions: ReproFile['actions'],
  o: { baseUrl: string; chrome?: string; waitUntil?: WaitUntil; checkLinks?: boolean; screenshotDir?: string; screenshotPrefix?: string; auth?: PreparedAuth },
): Promise<{ result: ReplayResult; screenshots: string[] }> {
  const browser = await Browser.launch({ executablePath: o.chrome, waitUntil: o.waitUntil });
  const screenshots: string[] = [];
  try {
    const page = await browser.newPage();
    await o.auth?.apply(page, o.baseUrl);
    const result = await replay(actions, page, {
      baseUrl: o.baseUrl,
      checkLinks: o.checkLinks,
      onAssertionFailed: async (index, p) => {
        if (!o.screenshotDir) return;
        await mkdir(o.screenshotDir, { recursive: true });
        const file = join(o.screenshotDir, `${o.screenshotPrefix}-${index}.png`);
        await writeFile(file, await p.screenshot());
        screenshots.push(slash(file));
      },
    });
    return { result, screenshots };
  } finally {
    await browser.close();
  }
}

export async function verifyOne(criterion: Criterion, o: VerifyOptions & { dir: string }): Promise<VerifyResult> {
  const auth = o.prepared ?? (await prepareAuth(o));
  const browser = await Browser.launch({ executablePath: o.chrome, waitUntil: o.waitUntil });
  let agent: AgentResult;
  try {
    const page = await browser.newPage();
    await auth.apply(page, o.baseUrl);
    agent = await verifyCriterion({
      page,
      model: o.model,
      criterion: { id: criterion.id, text: criterion.text },
      baseUrl: o.baseUrl,
      maxSteps: o.maxSteps,
      budgetTokens: o.budgetTokens,
      checkLinks: o.checkLinks,
    });
  } finally {
    await browser.close();
  }

  const findings: ResultFinding[] = [];
  let screenshots: string[] = [];
  let repro: string | undefined;

  if (agent.findings.length > 0) {
    const confirm = o.confirm ?? DEFAULT_CONFIRM;
    const rounds: { result: ReplayResult; screenshots: string[] }[] = [];
    for (let i = 0; i < confirm.of; i++) {
      rounds.push(
        await freshReplay(agent.actions, {
          baseUrl: o.baseUrl,
          chrome: o.chrome,
          waitUntil: o.waitUntil,
          checkLinks: o.checkLinks,
          auth,
          screenshotDir: join(o.dir, 'screenshots'),
          screenshotPrefix: i === 0 ? criterion.id : `${criterion.id}-r${i + 1}`,
        }),
      );
    }
    screenshots = [...new Set(rounds.flatMap((r) => r.screenshots))];
    const fr = rounds[0]!;
    for (const f of agent.findings) {
      let hits = 0;
      for (const round of rounds) {
        const replayed = new Set(round.result.findings.map(findingKey));
        const held =
          f.kind === 'violation'
            ? agent.violations.some((v) => v.assertIndex === f.step && v.title === f.title && round.result.assertionFailed.get(v.assertIndex) === true)
            : replayed.has(findingKey(f));
        if (held) hits++;
      }
      const confirmed = hits >= confirm.need;
      findings.push({ ...attributeFinding(f, { baseUrl: o.baseUrl, strict: o.strictDetectors }), confirmed });
    }
    const counts = (f: ResultFinding): boolean => f.confirmed && !f.downgraded;
    if (findings.some(counts)) {
      const confirmedTitles = new Set(findings.filter(counts).map((f) => f.title));
      const file: ReproFile = {
        version: 1,
        criterionId: criterion.id,
        baseUrl: sanitizeBaseUrl(o.baseUrl).stored,
        ...(o.checkLinks ? { checkLinks: true } : {}),
        actions: agent.actions,
        violations: agent.violations.filter((v) => confirmedTitles.has(v.title)).map(({ title, expected, actual, assertIndex }) => ({ title, expected, actual, assertIndex })),
        detectors: findings.filter((f) => counts(f) && f.kind !== 'violation').map((f) => ({ kind: f.kind, title: f.title })),
      };
      const path = join(o.dir, 'repro', `${criterion.id}.json`);
      await mkdir(join(o.dir, 'repro'), { recursive: true });
      await writeFile(path, JSON.stringify(file, null, 2));
      repro = slash(path);
      if (o.variants) await attachVariants(path, file, { baseUrl: o.baseUrl, chrome: o.chrome, waitUntil: o.waitUntil, auth });
    }
  }

  const refuted = findings.some((f) => f.confirmed && f.severity >= REFUTE_SEVERITY);
  const verdict = refuted ? 'refuted' : agent.outcome === 'concluded' && agent.holds ? 'held' : 'inconclusive';
  return {
    criterionId: criterion.id,
    criterion: criterion.text,
    verdict,
    outcome: agent.outcome,
    summary: agent.summary,
    error: agent.error,
    findings,
    actions: agent.actions,
    screenshots,
    repro,
    steps: agent.steps,
    usage: agent.usage,
    tokens: agent.usage.input + agent.usage.output,
    budgetTokens: agent.budgetTokens,
    assertionsPassed: agent.assertionsPassed,
    backedBy: agent.backedBy,
  };
}

/** The result for a criterion that was never started because the overall --timeout had passed. */
export function timedOutResult(c: Criterion, seconds: number): VerifyResult {
  return {
    criterionId: c.id,
    criterion: c.text,
    verdict: 'inconclusive',
    outcome: 'timeout',
    summary: `Not tried: the overall --timeout of ${seconds} seconds had passed before this criterion started, so its verdict is inconclusive.`,
    error: `overall timeout of ${seconds}s reached before this criterion started`,
    findings: [],
    actions: [],
    screenshots: [],
    steps: 0,
    usage: { input: 0, output: 0 },
  };
}

export async function verify(o: VerifyOptions): Promise<VerifyRun[]> {
  const dir = o.dir ?? '.okproof';
  const runs: VerifyRun[] = [];
  const prepared = await prepareAuth(o);
  const clock = o.now ?? Date.now;
  const started = clock();
  for (const f of await proofFiles(dir, o.issue)) {
    const proof = parseProof(await readFile(join(dir, f), 'utf8'));
    const results = await mapLimit(proof.criteria, o.concurrency ?? 1, async (c) => {
      if (deadlineExceeded(started, clock(), o.timeoutSeconds)) {
        o.log?.(`  ${c.id}: not started (overall timeout of ${o.timeoutSeconds}s reached)`);
        return timedOutResult(c, o.timeoutSeconds!);
      }
      o.log?.(`verifying ${c.id} ${c.text}`);
      const r = await verifyOne(c, { ...o, dir, prepared });
      o.log?.(`  ${c.id}: ${r.verdict}${r.findings.length ? ` (${r.findings.filter((x) => x.confirmed).length} confirmed, ${r.findings.filter((x) => !x.confirmed).length} unconfirmed)` : ''}`);
      return r;
    });
    const file = join(dir, `verify-${proof.issue}.json`);
    const body: VerifyFile = { issue: proof.issue, title: proof.title, baseUrl: sanitizeBaseUrl(o.baseUrl).stored, criteriaHash: criteriaHash(proof), produced: producedStamp(), results };
    await writeFile(file, JSON.stringify(body, null, 2));
    runs.push({ issue: proof.issue, file: slash(file), results });
  }
  return runs;
}

export interface ReplayOnlyResult {
  /** The repro file name, e.g. "142.1.json". */
  file?: string;
  /** sha256 of that repro file as replayed, so the gate can tell the result belongs to the file in the tree. */
  sha256?: string;
  /** True when the replay stopped early (an element was gone, or a goto left the app origin). */
  aborted?: boolean;
  /** True when a goto to another origin was refused. The repro is not trustworthy; treat it as a failure. */
  refused?: boolean;
  criterionId: string;
  /** True when the bug is still there. */
  reproduced: boolean;
  lines: string[];
}

/** Re-runs saved repro scripts with no model. Free, so it is safe in CI. */
export async function replayOnly(o: { dir?: string; issue?: string; baseUrl?: string; chrome?: string; waitUntil?: WaitUntil; confirm?: Confirm; variants?: boolean; authB?: AuthOptions; warn?: (line: string) => void } & AuthOptions): Promise<ReplayOnlyResult[]> {
  const dir = o.dir ?? '.okproof';
  const auth = await prepareAuth(o);
  const authB = o.authB ? await prepareAuth(o.authB) : undefined;
  let warnedIdentity = false;
  let names: string[];
  try {
    names = (await readdir(join(dir, 'repro'))).filter((n) => n.endsWith('.json') && (!o.issue || n.startsWith(`${o.issue}.`)));
  } catch {
    names = [];
  }
  const out: ReplayOnlyResult[] = [];
  // Credentials must never follow a repro file to a host the repro (a file anyone can edit) names.
  const repros = new Map<string, ReproFile>();
  const hashes = new Map<string, string>();
  for (const name of names) {
    const text = await readFile(join(dir, 'repro', name), 'utf8');
    const repro = parseRepro(text, `repro/${name}`);
    repros.set(name, repro);
    hashes.set(name, createHash('sha256').update(text).digest('hex'));
    // The base URL must be http(s); one that comes from the repro file (not --url) may not be a loopback or private host.
    if (o.baseUrl !== undefined) validateBaseUrl(o.baseUrl, { label: '--url' });
    else validateBaseUrl(String(repro.baseUrl), { fromRepro: true, label: `repro/${name}: baseUrl` });
    if (auth.active) {
      if (o.baseUrl === undefined) {
        throw new Error('--replay-only with --header, --storage-state or --login needs --url <baseUrl>: without it the host comes from the repro file, and your credentials would be sent there.');
      }
      let want: string;
      let have: string;
      try {
        want = new URL(o.baseUrl).origin;
        have = new URL(repro.baseUrl).origin;
      } catch {
        throw new Error(`repro/${name}: baseUrl is not a URL. Refusing to replay it with credentials.`);
      }
      if (want !== have) {
        throw new Error(`repro/${name} was recorded against ${have}, not ${want} (--url). Refusing to replay it with credentials; re-run okproof verify against ${want} to record a new repro.`);
      }
    }
  }
  for (const name of names) {
    const repro = repros.get(name)!;
    const confirm = o.confirm ?? DEFAULT_CONFIRM;
    const baseUrl = o.baseUrl ?? repro.baseUrl;
    const actors = hasActors(repro.actions);
    const lines: string[] = [];
    if (actors && !warnedIdentity) {
      const w = sameIdentityWarning(o, o.authB);
      if (w) (o.warn ?? ((l: string) => console.error(l)))(w);
      warnedIdentity = true;
    }
    let hits = 0;
    let result!: ReplayResult;
    let refusedAny = false;
    for (let round = 0; round < confirm.of; round++) {
      // A repro with actor tags (two-actors) needs one browser context per actor.
      result = actors
        ? await replayWithActors(repro.actions, { baseUrl, chrome: o.chrome, waitUntil: o.waitUntil, auth, authB })
        : (await freshReplay(repro.actions, { baseUrl, chrome: o.chrome, waitUntil: o.waitUntil, checkLinks: repro.checkLinks, auth })).result;
      refusedAny ||= result.refusedOrigin === true;
      const replayed = new Set(result.findings.map(findingKey));
      const again = repro.violations.some((v) => result.assertionFailed.get(v.assertIndex) === true) || repro.detectors.some((d) => replayed.has(findingKey(d)));
      if (again) hits++;
      if (round === 0) {
        for (const v of repro.violations) lines.push(result.assertionFailed.get(v.assertIndex) === true ? `still failing: ${v.title}` : `no longer failing: ${v.title}`);
        for (const d of repro.detectors) lines.push(replayed.has(findingKey(d)) ? `still detected: ${d.title}` : `no longer detected: ${d.title}`);
      }
    }
    let reproduced = hits >= confirm.need;
    if (confirm.of > 1) lines.push(`reproduced in ${hits} of ${confirm.of} replays (needs ${confirm.need})`);
    if (result.abortedAt !== undefined) lines.push(`replay stopped at step ${result.abortedAt + 1}: ${result.abortReason}`);
    if (o.variants && !actors) {
      const variants = await runVariants(repro, { baseUrl, chrome: o.chrome, waitUntil: o.waitUntil, auth });
      for (const v of variants) lines.push(`variant ${v.name}: ${v.result}${v.note ? ` (${v.note})` : ''}`);
      lines.push(variantSummary(variants));
      const narrow = narrowFix(reproduced, variants);
      if (narrow) lines.push(narrow);
      const rewritten = JSON.stringify({ ...repro, variants }, null, 2);
      await writeFile(join(dir, 'repro', name), rewritten);
      // The replay result names the file as it is now, so the gate's hash check still matches.
      hashes.set(name, createHash('sha256').update(rewritten).digest('hex'));
      // A narrow fix is still a failure of the class: report it as reproduced.
      if (narrow) reproduced = true;
    }
    out.push({ file: name, sha256: hashes.get(name), criterionId: repro.criterionId, reproduced, lines, ...(result.abortedAt !== undefined ? { aborted: true } : {}), ...(refusedAny ? { refused: true } : {}) });
  }
  return out;
}

/**
 * `okproof verify --dry-run`: what a run would do and a rough ceiling on model tokens. Starts no browser and no model.
 * The ceiling is the per-criterion token budget times the criteria the probes may not settle; an unlimited
 * budget (0) is estimated from the step limit at about 3000 tokens a step.
 */
export async function planVerify(o: { dir?: string; issue?: string; maxSteps: number; budgetTokens: number; probes: boolean; confirm: Confirm }): Promise<string[]> {
  const dir = o.dir ?? '.okproof';
  const perCriterion = o.budgetTokens > 0 ? o.budgetTokens : o.maxSteps * 3000;
  const lines: string[] = [];
  let criteria = 0;
  for (const f of await proofFiles(dir, o.issue)) {
    const proof = parseProof(await readFile(join(dir, f), 'utf8'));
    lines.push(`#${proof.issue} ${proof.title}`);
    for (const c of proof.criteria) {
      criteria++;
      const probes = o.probes ? matchProbes(c.text).map((p) => p.id) : [];
      lines.push(`  ${c.id} ${c.text}${probes.length ? ` [probes first: ${probes.join(', ')}]` : ''}`);
    }
  }
  lines.push(
    `dry run: ${criteria} criteri${criteria === 1 ? 'on' : 'a'}, up to ${o.maxSteps} steps each, ${o.confirm.of > 1 ? `findings confirmed by ${o.confirm.need} of ${o.confirm.of} replays` : 'replay confirmation 1 of 1'}.`,
    `rough ceiling: ${criteria * perCriterion} model tokens (${perCriterion} per criterion${o.budgetTokens > 0 ? ' budget' : ' estimated'}); probes use none, so the real figure is lower. No browser or model was started.`,
  );
  return lines;
}
