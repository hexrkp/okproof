import type { Ledger } from './ledger.js';
/** Criteria that are met on tests alone and would still need a look at the deployed app. */
export declare function needsLiveCheck(ledger: Ledger): Array<{
    id: string;
    why: string;
}>;
/** The single most important reason this ledger is not a pass, or undefined when it is one. */
export declare function blockingReason(ledger: Ledger): string | undefined;
export declare function renderDecision(ledger: Ledger): string[];
