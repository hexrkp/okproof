export interface PushOptions {
    repo: string;
    issue: number;
    /** Criterion texts of the proof file, in order. */
    criteria: string[];
    /** GITHUB_TOKEN or GH_TOKEN; the token needs `issues: write`. */
    token: string | undefined;
    apiUrl?: string;
    fetchImpl?: typeof fetch;
}
export interface PushResult {
    /** Criteria that were missing from the issue, in order. */
    added: string[];
    /** Whether a PATCH was sent. */
    patched: boolean;
    /** The issue body after the push. */
    body: string;
    title: string;
}
/**
 * The body with the missing criteria appended. A plain list is tried first; if the issue scopes criteria to an
 * "Acceptance criteria" heading and the list would fall outside it, the list goes under such a heading instead.
 * Throws if neither leaves the criteria recognised (for example the body ends inside a code block).
 */
export declare function appendCriteria(body: string, missing: string[]): string;
export declare function pushMissingCriteria(opts: PushOptions): Promise<PushResult>;
