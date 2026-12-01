// Several results files in one run: Playwright shards, Cypress per-spec files,
// Jest projects, monorepo packages. `--results` takes repeated values and globs
// (no regular expression is ever built from the pattern: lint's globMatch does
// the matching), every file is read with the size cap, and the outcomes are
// merged with one dedupe rule that can only make a verdict worse, never better.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { parseCTRF } from './ctrf.js';
import { inspectResults, type ResultsMeta } from './results-meta.js';
import { parseJUnit } from './junit.js';
import type { TestOutcome } from './ledger.js';
import { MAX_GLOB_CHARS, globMatch } from './lint.js';
import { readResultsFile } from './results-file.js';

export const sha256Hex = (text: string): string => createHash('sha256').update(text).digest('hex');

/** Parses a results file; the format is guessed from the extension and first character unless given. */
export function parseResults(text: string, file: string, format?: string): TestOutcome[] {
  if (format !== undefined && format !== 'junit' && format !== 'ctrf') throw new Error(`Unknown --format "${format}". Use junit or ctrf.`);
  const kind = format ?? (file.toLowerCase().endsWith('.json') || text.trimStart().startsWith('{') ? 'ctrf' : 'junit');
  return kind === 'ctrf' ? parseCTRF(text) : parseJUnit(text);
}

/** Most result files one run may read, and the most bytes across them. */
export const MAX_RESULT_FILES = 1000;
export const MAX_TOTAL_RESULT_BYTES = 200 * 1024 * 1024;
const MAX_WALK_ENTRIES = 200_000;

export interface ResultsFileRecord {
  /** Relative to the working directory, forward slashes. */
  path: string;
  sha256: string;
}

/**
 * Which run built a ledger. Two field sets name the same facts and both are always written, so readers of either
 * shape keep working: id/sha/timestamp and run_id/commit/at.
 */
export interface RunIdentity {
  /** GITHUB_RUN_ID (with GITHUB_RUN_ATTEMPT when present), when running in CI. */
  id?: string;
  /** The commit the ledger was built on: GITHUB_SHA, else `git rev-parse HEAD`. */
  sha?: string;
  /** When the ledger was built, ISO 8601. */
  timestamp: string;
  /** Same as sha. */
  commit?: string;
  /** GITHUB_RUN_ID alone, without the attempt. */
  run_id?: string;
  /** Same as timestamp. */
  at: string;
}

export interface LoadedResults {
  outcomes: TestOutcome[];
  files: ResultsFileRecord[];
  /** sha256 of the one file's text; for several files, of the sorted "path:sha256" lines. Stands in for results_sha256. */
  digest: string;
  /** What each file says about itself (build identity, truncation); a file that cannot be inspected is left out. */
  metas: ResultsMeta[];
  /** Things worth telling the user about the files themselves, one line each. */
  warnings: string[];
}

const hasGlob = (s: string): boolean => s.includes('*') || s.includes('?');
const slashes = (s: string): string => s.split(sep).join('/').replace(/\\/g, '/');

/** Splits `--results` values: one per line, so a glob or path with spaces survives. Empty lines are dropped. */
export function splitResultsSpec(values: string[]): string[] {
  const out: string[] = [];
  for (const v of values) for (const line of v.split(/\r?\n/)) if (line.trim() !== '') out.push(line.trim());
  return out;
}

async function expandGlob(spec: string, cwd: string): Promise<string[]> {
  if (spec.length > MAX_GLOB_CHARS) throw new Error(`--results pattern is longer than ${MAX_GLOB_CHARS} characters.`);
  const norm = slashes(spec).replace(/^\.\//, '');
  const segs = norm.split('/');
  const firstGlob = segs.findIndex(hasGlob);
  const prefix = segs.slice(0, firstGlob).join('/');
  const root = isAbsolute(norm) || /^[A-Za-z]:/.test(norm) ? prefix : prefix === '' ? '.' : prefix;
  const baseAbs = resolve(cwd, root === '' ? '/' : root);
  const tail = segs.slice(firstGlob).join('/');
  const found: string[] = [];
  const stack = [baseAbs];
  let visited = 0;
  while (stack.length > 0) {
    const d = stack.pop()!;
    let entries;
    try {
      entries = await readdir(d, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      if (++visited > MAX_WALK_ENTRIES) throw new Error(`--results "${spec}" would scan more than ${MAX_WALK_ENTRIES} entries. Narrow the pattern.`);
      const full = join(d, e.name);
      if (e.isDirectory()) {
        if (e.name !== '.git' && e.name !== 'node_modules') stack.push(full);
      } else if (e.isFile()) {
        if (globMatch(tail, slashes(relative(baseAbs, full)))) found.push(full);
      }
    }
  }
  return found;
}

/**
 * Turns `--results` values into a sorted list of distinct files. A value with
 * `*` or `?` is a glob matched from its first non-glob directory; any other
 * value is a file that must exist. A glob that matches nothing is an error, so
 * a typo can never turn into "no results".
 */
export async function expandResults(specs: string[], cwd: string = process.cwd()): Promise<string[]> {
  const files = new Set<string>();
  for (const spec of specs) {
    if (hasGlob(spec)) {
      const hits = await expandGlob(spec, cwd);
      if (hits.length === 0) throw new Error(`No file matches --results "${spec}". Quote the glob so your shell does not expand it, and check the path.`);
      for (const h of hits) files.add(resolve(h));
    } else {
      files.add(resolve(cwd, spec));
    }
    if (files.size > MAX_RESULT_FILES) throw new Error(`--results matches more than ${MAX_RESULT_FILES} files.`);
  }
  return [...files].sort();
}

const RANK: Record<string, number> = { passed: 0, flaky: 1, skipped: 2, other: 3, 'timed-out': 3, failed: 4 };
const rank = (s: string): number => RANK[s] ?? 3;

const keyOf = (o: TestOutcome): string => [o.file ?? '', o.classname ?? '', o.suite ?? '', o.title].join('\u0000');

/** The weaker of two assertion counts; an unknown count is weaker than any known one. */
const weaker = (a: number | undefined, b: number | undefined): number | undefined => (a === undefined || b === undefined ? undefined : Math.min(a, b));

/**
 * Merges outcomes from several files. The same test (file + classname + suite +
 * name) reported by two different files is one outcome: the worst status wins
 * and the weakest assertion count wins, so a failure in one shard is never hidden
 * by a pass in another. Two identical outcomes inside one file are both kept.
 */
export function mergeOutcomes(parts: TestOutcome[][]): TestOutcome[] {
  const out: TestOutcome[] = [];
  const seen = new Map<string, { part: number; index: number }>();
  parts.forEach((outcomes, part) => {
    for (const o of outcomes) {
      const key = keyOf(o);
      const prior = seen.get(key);
      if (prior && prior.part !== part) {
        const cur = out[prior.index]!;
        const worse = rank(o.status) > rank(cur.status) ? o : cur;
        const merged: TestOutcome = { ...worse };
        const a = weaker(cur.assertions, o.assertions);
        if (a === undefined) delete merged.assertions;
        else merged.assertions = a;
        out[prior.index] = merged;
        continue;
      }
      out.push(o);
      if (!seen.has(key)) seen.set(key, { part, index: out.length - 1 });
    }
  });
  return out;
}

/** Reads, parses and merges every file the specs name. */
/** Playwright's JUnit reporter writes [[ATTACHMENT|path]] markers into system-out, which other runners do not. */
function looksLikePlaywrightJUnit(text: string): boolean {
  return text.includes('[[ATTACHMENT|') && text.includes('<testsuite');
}

export async function loadResults(specs: string[], opts: { format?: string; cwd?: string; literal?: boolean } = {}): Promise<LoadedResults> {
  const cwd = opts.cwd ?? process.cwd();
  // literal: every spec is exactly one file path; no globbing (the caller already confined it).
  const paths = opts.literal ? [...new Set(specs.map((s) => resolve(cwd, s)))].sort() : await expandResults(specs, cwd);
  if (paths.length === 0) throw new Error('No test results given.');
  const parts: TestOutcome[][] = [];
  const metas: ResultsMeta[] = [];
  const files: ResultsFileRecord[] = [];
  const warnings: string[] = [];
  let total = 0;
  for (const p of paths) {
    const text = await readResultsFile(p);
    if (looksLikePlaywrightJUnit(text)) {
      warnings.push(`okproof: ${slashes(relative(cwd, p))} looks like Playwright's JUnit output, which shows a test that passed on retry as a plain pass, so a flaky test cannot be detected from it. Use the okproof reporter or CTRF for Playwright to get the flaky verdict.`);
    }
    total += text.length;
    if (total > MAX_TOTAL_RESULT_BYTES) throw new Error(`Test results across all files are larger than ${MAX_TOTAL_RESULT_BYTES / (1024 * 1024)} MB.`);
    parts.push(parseResults(text, p, opts.format));
    try {
      metas.push(inspectResults(text, p, opts.format));
    } catch {
      /* parseResults already accepted the file; a failed inspection only means no build identity */
    }
    const rel = slashes(relative(cwd, p));
    files.push({ path: rel, sha256: sha256Hex(text) });
  }
  const digest = files.length === 1 ? files[0]!.sha256 : sha256Hex(files.map((f) => `${f.path}:${f.sha256}`).join('\n'));
  return { outcomes: parts.length === 1 ? parts[0]! : mergeOutcomes(parts), files, digest, metas, warnings };
}

/** Where this run came from. Values are read from the environment as given; they are only ever recorded, never used to build a URL. */
export function runIdentity(env: NodeJS.ProcessEnv = process.env, now: Date = new Date()): RunIdentity {
  const clean = (v: string | undefined, re: RegExp): string | undefined => (v !== undefined && re.test(v) ? v : undefined);
  const runId = clean(env.GITHUB_RUN_ID, /^[0-9]{1,20}$/);
  const attempt = clean(env.GITHUB_RUN_ATTEMPT, /^[0-9]{1,5}$/);
  let sha = clean(env.GITHUB_SHA, /^[0-9a-f]{7,64}$/i);
  if (!sha) {
    try {
      const g = spawnSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', timeout: 5000 });
      if (g.status === 0 && /^[0-9a-f]{7,64}$/i.test(g.stdout.trim())) sha = g.stdout.trim();
    } catch {
      /* no git */
    }
  }
  const timestamp = now.toISOString();
  return {
    ...(runId ? { id: attempt ? `${runId}.${attempt}` : runId, run_id: runId } : {}),
    ...(sha ? { sha: sha.toLowerCase(), commit: sha.toLowerCase() } : {}),
    timestamp,
    at: timestamp,
  };
}

/** The commit a ledger says it was built on, from either field set. */
export function runCommit(run: { commit?: string; sha?: string } | undefined): string | undefined {
  return run?.commit ?? run?.sha;
}

/** When a ledger says it was built, from either field set. */
export function runTime(run: { at?: string; timestamp?: string } | undefined): string | undefined {
  return run?.at ?? run?.timestamp;
}
