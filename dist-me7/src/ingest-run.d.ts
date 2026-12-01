import type { EvidenceLevel } from './evidence.js';
import type { TagScope } from './tag-scope.js';
import type { LintRequest } from './trust.js';
export interface IngestOptions {
    format?: string;
    strictAssertions?: boolean;
    lint?: LintRequest;
    minLevel?: EvidenceLevel;
    proofMatchesBase?: boolean;
    tagScope?: TagScope;
    allowQuarantined?: boolean;
    /** Issues the pull request links; each needs a proof file in one of the folders or the verdict is "not proven" (same as okproof gate). */
    requireIssues?: string[];
    /** Skip the pull request comment (the job summary is still written). The Action sets it when `comment` is false. */
    noComment?: boolean;
    env?: NodeJS.ProcessEnv;
    fetchImpl?: typeof fetch;
}
export interface IngestArgs {
    results: string[];
    dirs: string[];
}
/**
 * `ingest <results> [dir]` (the original form: the results value may be a glob, and may hold several lines)
 * or `ingest --results <file|glob> [--results ...] [--dir <folder> ...]`.
 */
export declare function parseIngestArgs(list: string[]): IngestArgs;
/** Returns the exit code. */
export declare function runIngest(list: string[], opts?: IngestOptions): Promise<number>;
