// Trust: what the merge gate may and may not believe.
//
// A ledger on disk is only a claim that some test run produced it. Anyone who
// can commit can write a ledger by hand, so the gate can rebuild ledgers in
// memory from this job's test results (`okproof gate --results`) and ignore
// whatever is committed. This file also holds the checks that stop a proof file
// from being renamed or swapped for a different issue's.
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { evaluateGate, parseIssueList, proofNameProblems, requiredIssueProblems } from './gate.js';
import { buildLedger, parseLedgerText, type Ledger, type TestOutcome } from './ledger.js';
import { proofDirs } from './args.js';
import { loadResults, parseResults, runIdentity, sha256Hex, splitResultsSpec, type LoadedResults, type RunIdentity } from './results-merge.js';
import type { LintResult } from './lint.js';
import { prepareOutcomes } from './prepare.js';
import type { TagScope } from './tag-scope.js';
import { parseProof, readJsonFileSafe, readProofFileSafe } from './proof.js';
import { applyVerifyFile, readVerifyFile } from './verify/ledger.js';
import { assessMetas } from './build-identity.js';
import { readAdversarialDetailed, type EvidenceLevel } from './evidence.js';

export type ResultsFormat = 'junit' | 'ctrf';

/** What `--lint [path]` asks for: test files to scan, and whether unrelated tests fail. */
export interface LintRequest {
  /** Path or glob limiting the scan. Absent: every test file under the working directory. */
  tests?: string;
  strictRelevance?: boolean;
  /** Flag a test claiming more criteria than this. Default 3. */
  maxClaims?: number;
}

export { parseResults, sha256Hex };

async function proofNames(dir: string): Promise<string[]> {
  try {
    return (await readdir(dir)).filter((n) => n.endsWith('.md') && !n.startsWith('ledger-')).sort();
  } catch {
    return [];
  }
}

/** Everything `ledgersFromResults` and `okproof ingest` share about how outcomes become evidence. */
export interface FromResultsOptions {
  format?: string;
  strictAssertions?: boolean;
  lint?: LintRequest;
  report?: (line: string) => void;
  minLevel?: EvidenceLevel;
  proofMatchesBase?: boolean;
  tagScope?: TagScope;
  allowQuarantined?: boolean;
  /** Results already read (several proof folders share one run). */
  loaded?: LoadedResults;
  /** Called with the lint run, so a caller can point at file:line. */
  onLint?: (lint: LintResult) => void;
  /** Called with the outcomes after tag scope, lint and quarantine. */
  onOutcomes?: (outcomes: TestOutcome[]) => void;
  run?: RunIdentity;
  /** Treat `results` as exact file paths: no splitting on newlines, no globs (the MCP tools confine the path first). */
  literal?: boolean;
}

/**
 * Builds every ledger from the proof files and the results files (one path, a
 * list, or globs), in memory. Nothing is read from, or written to, a committed ledger.
 */
export async function ledgersFromResults(dir: string, results: string | string[], opts: FromResultsOptions = {}): Promise<Ledger[]> {
  const loaded = opts.loaded ?? (await loadResults(opts.literal ? (Array.isArray(results) ? results : [results]) : splitResultsSpec(Array.isArray(results) ? results : [results]), { format: opts.format, literal: opts.literal }));
  for (const w of loaded.warnings ?? []) opts.report?.(w);
  const prepared = await prepareOutcomes(loaded.outcomes, { dir, tagScope: opts.tagScope, lint: opts.lint, allowQuarantined: opts.allowQuarantined, report: opts.report });
  if (prepared.lint) opts.onLint?.(prepared.lint);
  if (!prepared.lintOk) throw new Error('okproof lint: a tagged test is possibly unrelated to its criterion, or claims too many criteria (--strict-relevance).');
  const outcomes = prepared.outcomes;
  opts.onOutcomes?.(outcomes);
  const results_sha256 = loaded.digest;
  const run = opts.run ?? runIdentity();
  const assessed = await assessMetas(loaded.metas);
  const ledgers: Ledger[] = [];
  for (const name of await proofNames(dir)) {
    const read = await readProofFileSafe(join(dir, name));
    if ('skipped' in read) continue; // a symlink or oversize proof file: evaluateGate reports it
    const source = read.text;
    let proof;
    try {
      proof = parseProof(source);
    } catch {
      continue; // evaluateGate reports the unparseable file
    }
    // Adversarial evidence (verify-, diff-, revert-*.json) counts only when this job produced it; say why a file was not used.
    const adv = await readAdversarialDetailed(dir, proof);
    for (const note of adv.ignored) opts.report?.(`okproof: ${note}`);
    // Built here from a results file read in this job, so this is the one place E4 can be attested.
    const built = buildLedger(proof, outcomes, {
      strictAssertions: opts.strictAssertions,
      minLevel: opts.minLevel,
      adversarial: adv.evidence,
      ci: { resultsBound: true, proofMatchesBase: opts.proofMatchesBase === true },
      run: assessed,
    });
    let ledger: Ledger = { ...built, results_sha256, proof_sha256: sha256Hex(source), results: loaded.files, run };
    // A confirmed verifier refutation can only make a criterion fail, never pass.
    const verified = await readVerifyFile(dir, ledger.issue);
    if (verified) ledger = applyVerifyFile(ledger, verified);
    ledgers.push(ledger);
  }
  return ledgers;
}

export { proofNameProblems, parseIssueList, requiredIssueProblems };

/** Why the committed ledgers cannot be trusted as evidence of a test run in this job. */
export async function unboundLedgerWarnings(dir: string): Promise<string[]> {
  const lines = [
    `warning: ledger is not bound to a test run in this job. The gate is trusting ${dir}/ledger-*.json as committed, and anyone who can commit can hand-write one. Pass --results <junit.xml|ctrf.json> to rebuild the ledgers from this job's own test results.`,
  ];
  let names: string[] = [];
  try {
    names = (await readdir(dir)).filter((n) => n.startsWith('ledger-') && n.endsWith('.json'));
  } catch {
    /* no folder */
  }
  for (const n of names.sort()) {
    try {
      const read = await readJsonFileSafe(join(dir, n));
      if ('skipped' in read) {
        lines.push(`warning: ${n} was not read: it ${read.skipped}.`);
        continue;
      }
      const parsed = parseLedgerText(read.text);
      if (!parsed.ok) continue; // evaluateGate fails the gate with the reasons
      if (!parsed.ledger.results_sha256) lines.push(`warning: ${n} records no results_sha256, so it was not written by okproof ingest.`);
    } catch {
      /* evaluateGate reports invalid JSON */
    }
  }
  return lines;
}

export interface GateArgs {
  /** Proof folders: every --dir, then the positional folder; default [".okproof"]. */
  dirs: string[];
  /** Results files or globs: every --results value. */
  results: string[];
  requireIssues: string[];
  allowEmpty: boolean;
  allowPreexisting: boolean;
  allowUncovered: boolean;
  allowSurvivors: boolean;
  requireVerify: boolean;
  allowQuarantined: boolean;
  json: boolean;
  /** Replay results written by okproof verify --replay-only --json <file>. */
  replays?: string;
  requireReplays: boolean;
  /** Compare the proof folders with this base (a ref or a commit): a weakened criterion fails the gate. */
  base?: string;
  /** A reviewer approved the criteria changes. */
  allowCriteriaChange: boolean;
  /** A reviewer approved the test changes (deleted, skipped, snapshot rewritten). */
  allowTestChange: boolean;
  /** With --base: do not run the criteria comparison. */
  skipCriteriaCheck: boolean;
  /** With --base: do not run the test-tampering check. */
  skipTamperCheck: boolean;
}

/** Parses the arguments after `okproof gate`. `--format` and `--lint` are handled by the caller. */
export function parseGateArgs(list: string[]): GateArgs {
  const out: GateArgs = { dirs: [], results: [], requireIssues: [], allowEmpty: false, allowPreexisting: false, allowUncovered: false, allowSurvivors: false, requireVerify: false, allowQuarantined: false, json: false, requireReplays: false, allowCriteriaChange: false, allowTestChange: false, skipCriteriaCheck: false, skipTamperCheck: false };
  const dirFlags: string[] = [];
  let positional: string | undefined;
  const need = (flag: string, v: string | undefined): string => {
    if (v === undefined || v.startsWith('--')) throw new Error(`${flag} needs a value.`);
    return v;
  };
  for (let i = 0; i < list.length; i++) {
    const a = list[i]!;
    if (a === '--allow-empty') out.allowEmpty = true;
    else if (a === '--allow-preexisting') out.allowPreexisting = true;
    else if (a === '--allow-uncovered') out.allowUncovered = true;
    else if (a === '--allow-survivors') out.allowSurvivors = true;
    else if (a === '--require-verify') out.requireVerify = true;
    else if (a === '--allow-quarantined') out.allowQuarantined = true;
    else if (a === '--json') out.json = true;
    else if (a === '--require-replays') out.requireReplays = true;
    else if (a === '--allow-criteria-change') out.allowCriteriaChange = true;
    else if (a === '--allow-test-change') out.allowTestChange = true;
    else if (a === '--skip-criteria-check') out.skipCriteriaCheck = true;
    else if (a === '--skip-tamper-check') out.skipTamperCheck = true;
    else if (a === '--base') out.base = need(a, list[++i]);
    else if (a.startsWith('--base=')) out.base = a.slice('--base='.length);
    else if (a === '--replays') out.replays = need(a, list[++i]);
    else if (a.startsWith('--replays=')) out.replays = a.slice('--replays='.length);
    else if (a === '--results') out.results.push(need(a, list[++i]));
    else if (a.startsWith('--results=')) out.results.push(a.slice('--results='.length));
    else if (a === '--dir') dirFlags.push(need(a, list[++i]));
    else if (a.startsWith('--dir=')) dirFlags.push(a.slice('--dir='.length));
    else if (a === '--require-issues') out.requireIssues.push(...parseIssueList(need(a, list[++i])));
    else if (a.startsWith('--require-issues=')) out.requireIssues.push(...parseIssueList(a.slice('--require-issues='.length)));
    else if (a.startsWith('--')) throw new Error(`Unknown option ${a} for okproof gate.`);
    else if (positional === undefined) positional = a;
    else throw new Error(`Unexpected argument "${a}". Give each proof folder with --dir, and quote a results glob.`);
  }
  out.dirs = proofDirs(dirFlags, positional);
  out.results = splitResultsSpec(out.results);
  return out;
}
