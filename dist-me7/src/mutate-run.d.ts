import { type ProducedStamp } from './evidence.js';
import { type Mutant } from './mutate.js';
export interface MutateOptions {
    test: string;
    results: string;
    format?: string;
    base?: string;
    dir?: string;
    issue?: string;
    /** Accept criteria that have surviving mutants. */
    allowSurvivors?: boolean;
    /** Most mutants run. Default 20. */
    maxMutants?: number;
    /** Seconds each test run may take; a mutant that times out counts as killed. Default 600. */
    timeoutSec?: number;
    cwd?: string;
    log?: (line: string) => void;
}
/** strong: every mutant in the files it depends on was killed. weakly-covered: some survived. unreached: it depends on no mutated file. */
export type MutateStatus = 'strong' | 'weakly-covered' | 'unreached' | 'failing' | 'untested';
export interface MutantRecord extends Mutant {
    /** killed: some passing criterion went red. survived: none did. invalid: the run wrote no results (likely a broken build), so it says nothing. */
    status: 'killed' | 'survived' | 'invalid';
    killedCriteria: string[];
}
export interface MutateCriterion {
    id: string;
    status: MutateStatus;
    allowed: boolean;
    killed: number;
    survived: number;
    /** Ids of the surviving mutants. */
    survivors: string[];
    /** Mutated files this criterion depends on (reverting or mutating them turns it red). */
    files: string[];
    reason?: string;
}
export interface MutateFile {
    version: 1;
    issue: string;
    baseRef: string;
    base: string;
    head: string;
    criteriaHash: string;
    produced?: ProducedStamp;
    allowSurvivors: boolean;
    maxMutants: number;
    /** Mutants that exist before the cap, and how many were run. */
    mutantsFound: number;
    mutants: MutantRecord[];
    criteria: MutateCriterion[];
}
export interface MutateResult {
    ok: boolean;
    files: string[];
    lines: string[];
    written: MutateFile[];
}
export declare function runMutate(opts: MutateOptions): Promise<MutateResult>;
