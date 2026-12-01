import { type Criterion } from '../proof.js';
import { type WaitUntil } from '../driver/index.js';
import { type AuthOptions, type PreparedAuth } from './auth.js';
import type { ModelClient } from './model.js';
import { type ReplayResult } from './replay.js';
import type { ReproFile, VerifyResult } from './types.js';
export interface VerifyOptions extends AuthOptions {
    /** Folder holding proof files. Default ".okproof". */
    dir?: string;
    /** Only this issue's proof file. */
    issue?: string;
    baseUrl: string;
    model: ModelClient;
    /** Path to a Chrome/Chromium/Edge binary. Default: auto-detect. */
    chrome?: string;
    /** What page loads wait for. Default 'load'. */
    waitUntil?: WaitUntil;
    maxSteps?: number;
    budgetTokens?: number;
    checkLinks?: boolean;
    /** Count every detector finding against the criterion, wherever it came from (the 0.1.0 behaviour). */
    strictDetectors?: boolean;
    /** A finding counts only when `need` of `of` fresh replays show it (default 1 of 1). */
    confirm?: Confirm;
    /** Criteria tried at once by verify() (the model-only path). Default 1. */
    concurrency?: number;
    /** Run the root-cause variants of every confirmed repro (library default off; the CLI turns it on). */
    variants?: boolean;
    /** Run the sequence checks (n-records, two-actors, in-app-navigation) for criteria whose words match (library default off; the CLI turns it on). */
    sequences?: boolean;
    /** Set by verify() so every criterion shares one validated auth setup. */
    prepared?: PreparedAuth;
    /** A separate identity for the second actor of the two-actors check (default: the same as the first). */
    authB?: AuthOptions;
    /** Stop starting new criteria after this many seconds in all (0 or absent: no limit). Criteria not started are inconclusive. */
    timeoutSeconds?: number;
    /** Clock for the overall timeout, in milliseconds (tests inject one). */
    now?: () => number;
    /** Progress lines. */
    log?: (line: string) => void;
}
export interface Confirm {
    need: number;
    of: number;
}
export declare const DEFAULT_CONFIRM: Confirm;
/** Parses "2of3" (or "2/3"). Throws a plain message otherwise. */
export declare function parseConfirm(text: string): Confirm;
/** Runs `fn` over `items` with at most `limit` in flight; results keep the input order. */
export declare function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]>;
export interface VerifyRun {
    issue: string;
    file: string;
    results: VerifyResult[];
}
/** Replays actions in a fresh browser, so cookies and storage from the agent run cannot leak in. */
export declare function freshReplay(actions: ReproFile['actions'], o: {
    baseUrl: string;
    chrome?: string;
    waitUntil?: WaitUntil;
    checkLinks?: boolean;
    screenshotDir?: string;
    screenshotPrefix?: string;
    auth?: PreparedAuth;
}): Promise<{
    result: ReplayResult;
    screenshots: string[];
}>;
export declare function verifyOne(criterion: Criterion, o: VerifyOptions & {
    dir: string;
}): Promise<VerifyResult>;
/** The result for a criterion that was never started because the overall --timeout had passed. */
export declare function timedOutResult(c: Criterion, seconds: number): VerifyResult;
export declare function verify(o: VerifyOptions): Promise<VerifyRun[]>;
export interface ReplayOnlyResult {
    /** The repro file name, e.g. "142.1.json". */
    file?: string;
    /** sha256 of that repro file as replayed, so the gate can tell the result belongs to the file in the tree. */
    sha256?: string;
    /** True when the replay stopped early (an element was gone, or a goto left the app origin). */
    aborted?: boolean;
    /** True when a goto to another origin was refused. The repro is not trustworthy; treat it as a failure. */
    refused?: boolean;
    criterionId: string;
    /** True when the bug is still there. */
    reproduced: boolean;
    lines: string[];
}
/** Re-runs saved repro scripts with no model. Free, so it is safe in CI. */
export declare function replayOnly(o: {
    dir?: string;
    issue?: string;
    baseUrl?: string;
    chrome?: string;
    waitUntil?: WaitUntil;
    confirm?: Confirm;
    variants?: boolean;
    authB?: AuthOptions;
    warn?: (line: string) => void;
} & AuthOptions): Promise<ReplayOnlyResult[]>;
/**
 * `okproof verify --dry-run`: what a run would do and a rough ceiling on model tokens. Starts no browser and no model.
 * The ceiling is the per-criterion token budget times the criteria the probes may not settle; an unlimited
 * budget (0) is estimated from the step limit at about 3000 tokens a step.
 */
export declare function planVerify(o: {
    dir?: string;
    issue?: string;
    maxSteps: number;
    budgetTokens: number;
    probes: boolean;
    confirm: Confirm;
}): Promise<string[]>;
