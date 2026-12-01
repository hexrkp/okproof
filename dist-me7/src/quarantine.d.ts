import type { TestOutcome } from './ledger.js';
export interface QuarantineEntry {
    test: string;
    owner: string;
    expires: string;
}
export interface QuarantineState {
    active: QuarantineEntry[];
    /** Entries that no longer apply: past their date, or with a date that does not parse. */
    expired: QuarantineEntry[];
    problems: string[];
}
export declare const QUARANTINE_FILE = "quarantine.json";
/** Epoch ms of an ISO date (YYYY-MM-DD means the end of that day, UTC) or datetime; undefined when it does not parse. */
export declare function parseExpiry(text: string): number | undefined;
export declare function readQuarantine(dir: string, now?: Date): Promise<QuarantineState>;
/** Marks flaky outcomes whose title equals an active entry's `test`. Other statuses are never quarantined. Returns new outcomes. */
export declare function applyQuarantine(outcomes: TestOutcome[], state: QuarantineState): {
    outcomes: TestOutcome[];
    honoured: QuarantineEntry[];
};
/** Output lines: what was honoured, what expired, what is wrong with the file. */
export declare function quarantineLines(state: QuarantineState, honoured: QuarantineEntry[]): string[];
