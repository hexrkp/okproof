import { type RunEnv } from './comment.js';
import { type GitHubEnv } from './github.js';
import { type Ledger } from './ledger.js';
export declare const CHECK_NAME = "okproof";
/** GitHub accepts at most 50 annotations per request. */
export declare const ANNOTATIONS_PER_REQUEST = 50;
/** More annotations than this are summarised, not sent. */
export declare const MAX_ANNOTATIONS = 200;
export interface CheckLocation {
    file: string;
    line: number;
}
export interface CheckGroup {
    dir: string;
    ledgers: Ledger[];
    /** Where a tagged test was found, by criterion id (from lint). */
    locations?: Map<string, CheckLocation>;
    /** Tags that name a criterion no proof file lists (from lint). */
    dangling?: {
        id: string;
        file: string;
        line: number;
    }[];
    /** Line of each criterion in its proof file, by criterion id: where an annotation lands when no test is known. */
    proofLines?: Map<string, CheckLocation>;
}
export interface Annotation {
    path: string;
    start_line: number;
    end_line: number;
    annotation_level: 'failure' | 'warning' | 'notice';
    title: string;
    message: string;
}
export interface CheckOutput {
    conclusion: 'success' | 'failure';
    title: string;
    summary: string;
    annotations: Annotation[];
    /** Annotations beyond MAX_ANNOTATIONS that were left out. */
    omitted: number;
}
/** A repository-relative path with forward slashes, or undefined for anything that could point outside the repository. */
export declare function repoPath(p: string): string | undefined;
/** Where each criterion of `proofFile` sits in it (1-based line). Reads checkbox lines in order, the same way the proof parser numbers them. */
export declare function proofLocations(dir: string, ledger: Ledger, cwd?: string): Promise<Map<string, CheckLocation>>;
/** The check run's conclusion, title, summary and annotations. Pure. */
export declare function buildCheckOutput(groups: CheckGroup[], gate: {
    ok: boolean;
    problems: string[];
}, opts?: {
    runUrl?: string;
}): CheckOutput;
type CheckEnv = GitHubEnv & RunEnv & {
    GITHUB_SHA?: string;
};
export interface CheckResult {
    status: 'created' | 'updated' | 'skipped';
    reason?: string;
    annotations?: number;
}
/**
 * Creates (or, when a previous okproof check run of this job has no annotations
 * to duplicate, updates) the `okproof` check run on the pull request head commit.
 * Never throws: every failure is a `skipped` result with a one-line reason.
 */
export declare function publishCheck(output: CheckOutput, env?: CheckEnv, fetchImpl?: typeof fetch, detailsUrl?: string): Promise<CheckResult>;
export {};
