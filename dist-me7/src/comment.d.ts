import { type Ledger } from './ledger.js';
/** Hidden marker a rerun uses to find and update its own comment. */
export declare const COMMENT_MARKER = "<!-- okproof-ledger -->";
/** owner/name as GitHub allows them. */
export declare const REPO_PATTERN: RegExp;
export interface RunEnv {
    GITHUB_SERVER_URL?: string;
    GITHUB_REPOSITORY?: string;
    GITHUB_RUN_ID?: string;
}
/**
 * The URL of this CI run, built only from validated parts (an https server with no
 * credentials, path, query or fragment; owner/name; a numeric run id). Anything else gives undefined.
 */
export declare function runUrl(env?: RunEnv): string | undefined;
/**
 * Cuts `body` to at most `max` characters at a line boundary (never in the middle
 * of a table row) and appends a footer saying how many criteria rows were left out.
 */
export declare function truncateAtRow(body: string, max: number, where?: string): string;
export interface ReportGroup {
    /** Proof folder, shown as a section heading when there is more than one group. */
    dir?: string;
    ledgers: Ledger[];
}
export interface ReportOptions {
    /** Evidence cells link here (the CI run). */
    runUrl?: string;
}
/**
 * The comment / summary body. The headline comes from the gate result when given
 * (the proof files are the source of truth, so a stale ledger is never "proven").
 * Without one it is recomputed from the entries, never read from `ledger.proven`.
 */
export declare function renderReport(groups: ReportGroup[], gate?: {
    ok: boolean;
    problems: string[];
}, options?: ReportOptions): string;
