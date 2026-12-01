import { type Completeness, type ResultsMeta } from './results-meta.js';
export interface BuildExpectation {
    /** Any one of these commits is acceptable (the Action lists the merge commit and the PR head). Lowercase hex, at least 7 digits. */
    commits: string[];
    /** Origin the tested app must have (scheme://host[:port]). */
    url?: string;
}
export interface BuildIdentity {
    commit?: string;
    url?: string;
    source: 'results' | 'env' | 'none';
}
export interface BuildCheck {
    ok: boolean;
    recorded: BuildIdentity;
    expected: BuildExpectation;
    /** Why it failed, in plain words. Absent when ok. */
    reason?: string;
}
export interface RunAssessment {
    build?: BuildCheck;
    partial?: Completeness;
}
/** Parses "abc1234,def5678" (blank items ignored). Throws on anything that is not a commit id. */
export declare function parseCommits(list: string): string[];
/** scheme://host[:port] of a URL, lowercased, or undefined when it is not an http(s) URL. */
export declare function originOf(url: string): string | undefined;
/** The expectation set by flags or the Action (OKPROOF_EXPECT_COMMIT, OKPROOF_EXPECT_URL), or undefined when none. */
export declare function resolveExpectation(env?: Record<string, string | undefined>): BuildExpectation | undefined;
/** A recorded commit matches when it equals an expected one, or one is a prefix of the other (at least 7 digits each). */
export declare function commitMatches(expected: string[], recorded: string): boolean;
/** The identity a run carries: the results file's own, else the environment's GITHUB_SHA. */
export declare function recordedIdentity(meta: ResultsMeta | undefined, env?: Record<string, string | undefined>): BuildIdentity;
/** Compares what was recorded with what was expected. Undefined when nothing was expected. */
export declare function checkBuild(expected: BuildExpectation | undefined, recorded: BuildIdentity): BuildCheck | undefined;
/** Builds the run assessment for a results file: build identity (when an expectation exists) and completeness. */
export declare function assessRun(text: string, file: string, format?: string, env?: Record<string, string | undefined>): Promise<RunAssessment>;
export declare function assessMeta(meta: ResultsMeta | undefined, env?: Record<string, string | undefined>): Promise<RunAssessment>;
/**
 * Assessment for several results files (one run in shards): a failed build check in any file fails the run,
 * and completeness is judged on the merged counts.
 */
export declare function assessMetas(metas: ResultsMeta[], env?: Record<string, string | undefined>): Promise<RunAssessment>;
/** Without a results file (the reporter path) there is only the environment to go on. */
export declare function assessEnvOnly(env?: Record<string, string | undefined>): RunAssessment;
interface EntryLike {
    verdict: string;
    reason?: string;
}
/**
 * Applies a run assessment to ledger entries in place: a failed build check turns every
 * criterion into wrong-build; an incomplete run turns criteria with no evidence into partial.
 */
export declare function applyRunAssessment<E extends EntryLike>(entries: E[], run: RunAssessment | undefined): E[];
/** What the gate adds when it checks a committed ledger (or one rebuilt without --expect) against an expectation. */
export declare function ledgerBuildProblem(issue: string, ledger: {
    build?: BuildCheck | {
        recorded?: BuildIdentity;
    };
}, expected: BuildExpectation | undefined): string | undefined;
/** The verifier must have driven the deployment under review: its baseUrl origin has to match --expect-url. */
export declare function verifyUrlProblem(dir: string, issue: string, expected: BuildExpectation | undefined): Promise<string | undefined>;
export {};
