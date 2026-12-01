import type { TestOutcome } from './ledger.js';
/** Every criterion id in every proof file of every folder. Unreadable proof files are skipped (okproof check reports them). */
export declare function knownCriterionIds(dirs: string[]): Promise<Set<string>>;
export interface DanglingTag {
    id: string;
    /** Titles of the tests that claim it (at most 5). */
    tests: string[];
}
export declare function danglingTags(outcomes: TestOutcome[], known: Set<string>): DanglingTag[];
/** One warning line per dangling tag. Warnings only: a stray tag never fails the gate by itself. */
export declare function danglingWarnings(tags: DanglingTag[]): string[];
