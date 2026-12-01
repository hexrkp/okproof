import { parseIssueList, proofNameProblems, requiredIssueProblems } from './gate.js';
import { type Ledger, type TestOutcome } from './ledger.js';
import { parseResults, sha256Hex, type LoadedResults, type RunIdentity } from './results-merge.js';
import type { LintResult } from './lint.js';
import type { TagScope } from './tag-scope.js';
import { type EvidenceLevel } from './evidence.js';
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
export declare function ledgersFromResults(dir: string, results: string | string[], opts?: FromResultsOptions): Promise<Ledger[]>;
export { proofNameProblems, parseIssueList, requiredIssueProblems };
/** Why the committed ledgers cannot be trusted as evidence of a test run in this job. */
export declare function unboundLedgerWarnings(dir: string): Promise<string[]>;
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
export declare function parseGateArgs(list: string[]): GateArgs;
