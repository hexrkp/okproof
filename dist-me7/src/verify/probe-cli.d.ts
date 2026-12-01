import type { WaitUntil } from '../driver/index.js';
import type { AuthOptions } from './auth.js';
import { type Effort, type ModelClient } from './model.js';
export interface ProbesCliOptions {
    dir: string;
    issue?: string;
    url: string;
    auth: AuthOptions;
    /** A separate identity for the second actor of the two-actors check. */
    authB?: AuthOptions;
    /** Stop starting new criteria after this many seconds (0 or absent: no limit). */
    timeoutSeconds?: number;
    waitUntil?: WaitUntil;
    /** 'only' never makes a model, so no key is read. */
    mode: 'first' | 'only';
    model?: string;
    effort?: Effort;
    maxSteps: number;
    strictDetectors: boolean;
    /** Root-cause variants of confirmed findings (CLI default on). */
    variants?: boolean;
    /** Sequence checks for criteria whose words match (CLI default on). */
    sequences?: boolean;
    /** Per-criterion token budget for the model part (0: none). */
    budgetTokens?: number;
    checkLinks?: boolean;
    confirm?: import('./run.js').Confirm;
    /** Criteria run at once, 1 to 8 (default 1). */
    concurrency?: number;
    /** Test hook: stands in for the Anthropic adapter. */
    makeModel?: () => ModelClient;
    log?: (line: string) => void;
}
/** Exit codes: 1 a criterion was refuted, 2 a criterion needed a model and none was available, else 0. */
export declare function runProbesCli(o: ProbesCliOptions): Promise<number>;
