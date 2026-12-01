import { type ProofFile } from './proof.js';
import type { TestOutcome } from './ledger.js';
import { type DiffCriterion, type DiffFile, type SideRecord } from './techniques.js';
export interface DiffOptions {
    /** Test command, run through the shell in each checkout. */
    test: string;
    /** Results file the command writes, relative to the repository root. */
    results: string;
    format?: string;
    base?: string;
    /** Proof folder. Default ".okproof". */
    dir?: string;
    issue?: string;
    allowPreexisting?: boolean;
    /** Seconds each side may run. Default 600. */
    timeoutSec?: number;
    cwd?: string;
    log?: (line: string) => void;
}
export interface DiffResult {
    /** False when some criterion is not-differential (and not allowed), regressed or failing. */
    ok: boolean;
    files: string[];
    lines: string[];
    written: DiffFile[];
}
export declare function sideRecord(outcomes: TestOutcome[] | undefined, id: string): SideRecord;
/** Pure: turns the two sides' test outcomes into one record per criterion. */
export declare function classify(proof: ProofFile, base: TestOutcome[] | undefined, head: TestOutcome[], allowPreexisting?: boolean): DiffCriterion[];
export declare function runDifferential(opts: DiffOptions): Promise<DiffResult>;
