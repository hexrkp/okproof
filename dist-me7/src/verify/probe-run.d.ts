import type { ModelClient } from './model.js';
import { runProbe } from './probes.js';
import { verifyOne, type VerifyOptions, type VerifyRun } from './run.js';
export interface ProbeVerifyOptions extends Omit<VerifyOptions, 'model'> {
    /** 'first' runs probes, then the model for what is left. 'only' never calls a model. */
    mode: 'first' | 'only';
    /** The model, or a function that makes it when first needed, so a missing key matters only if some criterion reaches the model. */
    model?: ModelClient | (() => ModelClient | Promise<ModelClient>);
    /**
     * How many criteria run at once (1 to 8, default 1). Results, files and the
     * log are in criterion order whatever the value; probes are shared (each runs
     * once) and the model is made once.
     */
    concurrency?: number;
    /** Test hook: stands in for the browser-driving steps. */
    deps?: {
        runProbe?: typeof runProbe;
        verifyOne?: typeof verifyOne;
    };
    /** Warnings (stderr by default), e.g. both actors sharing one identity. */
    warn?: (line: string) => void;
}
export declare const MAX_CONCURRENCY = 8;
/** Clamps a requested concurrency to a whole number from 1 to MAX_CONCURRENCY. */
export declare function clampConcurrency(n: number | undefined): number;
/** Runs `fn` over `items` with at most `limit` in flight; results keep the order of `items`. The first rejection stops new work and is rethrown. */
export declare function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]>;
export interface ProbeStats {
    criteria: number;
    /** Refuted by a probe, with no model. */
    refutedByProbes: number;
    /** Criteria no probe's keywords matched. */
    noMatchingProbe: number;
    /** Criteria that had matching probes but survived them. */
    survivedProbes: number;
    /** Criteria the model ran on. */
    modelUsed: number;
}
export interface ProbeVerifyOutcome {
    runs: VerifyRun[];
    stats: ProbeStats;
    /** Set when a criterion needed the model and none could be made (no key). */
    modelError?: string;
}
/** "probes covered 4/6 criteria; model used for 2" (and why). */
export declare function savingsLine(s: ProbeStats, mode: 'first' | 'only'): string;
export declare function verifyWithProbes(o: ProbeVerifyOptions): Promise<ProbeVerifyOutcome>;
