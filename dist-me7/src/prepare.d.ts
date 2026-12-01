import { type LintResult } from './lint.js';
import type { TestOutcome } from './ledger.js';
import { type TagScope } from './tag-scope.js';
import type { LintRequest } from './trust.js';
export interface PrepareOptions {
    /** The proof folder: its quarantine.json applies, and lint reads its criteria. */
    dir: string;
    tagScope?: TagScope;
    lint?: LintRequest;
    /** Honour <dir>/quarantine.json for flaky tests. Default false. */
    allowQuarantined?: boolean;
    report?: (line: string) => void;
    now?: Date;
}
export interface Prepared {
    outcomes: TestOutcome[];
    /** The lint run, when lint was asked for. */
    lint?: LintResult;
    /** False when strict relevance lint found a possibly unrelated or over-claiming test. */
    lintOk: boolean;
}
export declare function prepareOutcomes(raw: TestOutcome[], o: PrepareOptions): Promise<Prepared>;
