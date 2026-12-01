import { type ResultsMeta } from './results-meta.js';
import type { TestOutcome } from './ledger.js';
export declare const sha256Hex: (text: string) => string;
/** Parses a results file; the format is guessed from the extension and first character unless given. */
export declare function parseResults(text: string, file: string, format?: string): TestOutcome[];
/** Most result files one run may read, and the most bytes across them. */
export declare const MAX_RESULT_FILES = 1000;
export declare const MAX_TOTAL_RESULT_BYTES: number;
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
/** Splits `--results` values: one per line, so a glob or path with spaces survives. Empty lines are dropped. */
export declare function splitResultsSpec(values: string[]): string[];
/**
 * Turns `--results` values into a sorted list of distinct files. A value with
 * `*` or `?` is a glob matched from its first non-glob directory; any other
 * value is a file that must exist. A glob that matches nothing is an error, so
 * a typo can never turn into "no results".
 */
export declare function expandResults(specs: string[], cwd?: string): Promise<string[]>;
/**
 * Merges outcomes from several files. The same test (file + classname + suite +
 * name) reported by two different files is one outcome: the worst status wins
 * and the weakest assertion count wins, so a failure in one shard is never hidden
 * by a pass in another. Two identical outcomes inside one file are both kept.
 */
export declare function mergeOutcomes(parts: TestOutcome[][]): TestOutcome[];
export declare function loadResults(specs: string[], opts?: {
    format?: string;
    cwd?: string;
    literal?: boolean;
}): Promise<LoadedResults>;
/** Where this run came from. Values are read from the environment as given; they are only ever recorded, never used to build a URL. */
export declare function runIdentity(env?: NodeJS.ProcessEnv, now?: Date): RunIdentity;
/** The commit a ledger says it was built on, from either field set. */
export declare function runCommit(run: {
    commit?: string;
    sha?: string;
} | undefined): string | undefined;
/** When a ledger says it was built, from either field set. */
export declare function runTime(run: {
    at?: string;
    timestamp?: string;
} | undefined): string | undefined;
