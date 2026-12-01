import type { Ledger } from './ledger.js';
import { COMMENT_MARKER } from './comment.js';
import type { GateResult } from './gate.js';
export { COMMENT_MARKER };
export interface GitHubEnv {
    GITHUB_ACTIONS?: string;
    GITHUB_REPOSITORY?: string;
    GITHUB_EVENT_PATH?: string;
    GITHUB_REF?: string;
    GITHUB_STEP_SUMMARY?: string;
    GITHUB_API_URL?: string;
    GITHUB_TOKEN?: string;
    GH_TOKEN?: string;
    GITHUB_SERVER_URL?: string;
    GITHUB_RUN_ID?: string;
    /** Login that authors okproof's comment when GET /user is not allowed for the token (an app token). Default github-actions[bot]. */
    OKPROOF_COMMENT_AUTHOR?: string;
}
export interface PublishResult {
    summary: boolean;
    comment: 'created' | 'updated' | 'skipped';
    reason?: string;
}
/**
 * The headline comes from the gate result when given (the proof files are the
 * source of truth, so a stale ledger is never "proven"). Without one it is
 * recomputed from the entries, never read from `ledger.proven`.
 */
export declare function renderComment(ledgers: Ledger[], gate?: Pick<GateResult, 'ok' | 'problems'>, options?: {
    runUrl?: string;
}): string;
/** The pull request number from the event payload, or from refs/pull/N/merge. */
export declare function pullRequestNumber(env: GitHubEnv): Promise<number | undefined>;
/** GitHub rejects comments over 65,536 characters; stay under it. */
export declare const MAX_COMMENT_CHARS = 60000;
export declare function capBody(body: string): string;
/** The API origin: https only, no credentials, query or fragment. */
export declare function apiBase(raw: string | undefined): string | undefined;
export declare function publishToGitHub(ledgers: Ledger[], env?: GitHubEnv, fetchImpl?: typeof fetch, gate?: Pick<GateResult, 'ok' | 'problems'>, opts?: {
    body?: string;
    comment?: boolean;
}): Promise<PublishResult>;
