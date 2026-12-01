import { type WaitUntil } from '../driver/index.js';
import type { Action } from './actions.js';
import type { PreparedAuth } from './auth.js';
import type { ReproFile } from './types.js';
export type VariantResult = 'fails' | 'passes' | 'not-comparable' | 'error';
export interface VariantRecord {
    name: string;
    result: VariantResult;
    note?: string;
}
export interface VariantSpec {
    name: string;
    /** Set when the variant cannot be judged for this repro. */
    notComparable?: string;
    actions: Action[];
    /** Indexes (in `actions`) of the failing assertions this variant is judged by. */
    checks: number[];
}
type Repro = Pick<ReproFile, 'actions' | 'violations' | 'detectors'>;
interface ValueVariant {
    name: string;
    /** Maps a typed text to the varied text. */
    vary(t: string): string;
    /** The varied text no longer contains the original, so assertions on the original text cannot be reused. */
    replaces: boolean;
    numeric?: boolean;
}
export declare const VALUE_VARIANTS: readonly ValueVariant[];
/** The variants of a repro, as runnable action lists. Pure: no browser. */
export declare function generateVariants(repro: Repro): VariantSpec[];
export interface RunVariantsOptions {
    baseUrl: string;
    chrome?: string;
    waitUntil?: WaitUntil;
    auth?: PreparedAuth;
}
/** Runs every variant of a repro. One Chrome, one fresh context per variant. */
export declare function runVariants(repro: Repro, o: RunVariantsOptions): Promise<VariantRecord[]>;
/** Runs the variants of a saved repro and writes them into its file. Returns the records. */
export declare function attachVariants(path: string, repro: ReproFile, o: RunVariantsOptions): Promise<VariantRecord[]>;
/** "class breadth: 3 of 9 comparable variants also fail (empty, whitespace-only, ...)". */
export declare function variantSummary(v: VariantRecord[]): string;
/** A fix is narrow when the exact example passes now but variants still fail. */
export declare function narrowFix(exampleStillFails: boolean, v: VariantRecord[]): string | undefined;
export {};
