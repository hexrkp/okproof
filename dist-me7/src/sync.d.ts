import { type DriftCause } from './provenance.js';
/** The criteria text in an issue body, in order. See the header for the rules. */
export declare function issueCriteria(body: string): string[];
/** Renders a proof file for an issue. Throws if the issue lists no criteria. */
export declare function proofFromIssue(input: {
    issue: number;
    title: string;
    body: string;
}): string;
export interface CriterionRef {
    id: string;
    text: string;
}
export interface SyncResult {
    path: string;
    /** The proof file did not exist. */
    created: boolean;
    /** Criteria or title differ from the issue (the file was, or with write:false would be, rewritten). */
    changed: boolean;
    added: CriterionRef[];
    removed: CriterionRef[];
    /** Criteria kept as-is, with their ids after the sync. */
    unchanged: CriterionRef[];
    /** Kept criteria whose id changed because an earlier one was removed: tests tagged with `from` must be re-tagged `to`. */
    renumbered: Array<{
        text: string;
        from: string;
        to: string;
    }>;
    titleChanged: boolean;
    /** Why an existing proof file differs from the issue (set only when it does): see provenance.ts. */
    drift?: DriftCause;
    /** The okproof:issue line was added or refreshed without any criterion changing. */
    recordRefreshed?: boolean;
}
export interface SyncOptions {
    dir: string;
    issue: number;
    title: string;
    body: string;
    /** Compute the result without touching the disk. Default true (write). */
    write?: boolean;
    /** The directory `dir` must stay inside. Default process.cwd(). */
    cwd?: string;
    /** The issue's updated_at, recorded for people to read (never compared). */
    issueUpdatedAt?: string;
}
/**
 * Brings `<dir>/<issue>.md` in line with the issue. Criteria already in the
 * file keep their order (and so their ids); new ones are appended; ones the
 * issue no longer has are dropped. Order changes in the issue alone are not
 * drift. The file is rewritten from the issue, so hand-added notes in it are lost.
 */
export declare function syncProofFile(opts: SyncOptions): Promise<SyncResult>;
/** Human-readable lines for a sync result (warnings included). */
export declare function describeSync(issue: number, r: SyncResult, wrote: boolean): {
    lines: string[];
    warnings: string[];
};
export interface FetchedIssue {
    title: string;
    body: string;
    /** The issue's updated_at when GitHub sent one. */
    updatedAt?: string;
}
export interface FetchIssueOptions {
    repo: string;
    issue: number;
    token?: string;
    apiUrl?: string;
    fetchImpl?: typeof fetch;
}
/** GET /repos/{repo}/issues/{n}. Everything that shapes the URL is validated first. */
export declare function fetchIssue(opts: FetchIssueOptions): Promise<FetchedIssue>;
/**
 * Issue numbers a pull request body closes in the same repository
 * ("Closes #12", "fixes: #3", "Resolved #7"), in order, without duplicates.
 * Ignores fenced code, HTML comments (PR templates), and cross-repo
 * references like "Closes other/repo#5". Full issue URLs are not recognised.
 */
export declare function linkedIssues(prBody: string): number[];
