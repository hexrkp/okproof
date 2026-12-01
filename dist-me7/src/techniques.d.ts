import type { Ledger } from './ledger.js';
import { type ProofFile } from './proof.js';
export type SideState = 'pass' | 'fail' | 'missing';
export interface SideRecord {
    state: SideState;
    tests: {
        title: string;
        status: string;
    }[];
}
/**
 * proven-by-change  fails (or is missing) on the base, passes on HEAD
 * not-differential  passes on both: the test does not depend on this change
 * regressed         passes on the base, fails on HEAD
 * failing           fails on both
 * untested          no test claims it on HEAD
 */
export type DiffStatus = 'proven-by-change' | 'not-differential' | 'regressed' | 'failing' | 'untested';
export interface DiffCriterion {
    id: string;
    status: DiffStatus;
    /** True when a not-differential criterion is accepted (the {pre} marker or --allow-preexisting). */
    allowed: boolean;
    reason?: string;
    base: SideRecord;
    head: SideRecord;
}
export interface DiffFile {
    version: 1;
    issue: string;
    baseRef: string;
    /** The merge-base commit the base side was run at. */
    base: string;
    head: string;
    criteriaHash: string;
    allowPreexisting: boolean;
    criteria: DiffCriterion[];
}
/** covered: reverting some changed source file flips it to failing. uncovered: it never does. */
export type RevertStatus = 'covered' | 'uncovered' | 'failing' | 'untested';
export interface RevertCriterion {
    id: string;
    status: RevertStatus;
    allowed: boolean;
    /** Changed files (or directories, when files were grouped) whose reversion made it fail. */
    coveredBy: string[];
    reason?: string;
}
export interface RevertRun {
    label: string;
    files: string[];
    /** Criteria that passed unreverted and did not pass in this run. */
    flipped: string[];
    /** The run wrote no readable results at all (reverting broke the whole run). */
    resultsMissing: boolean;
}
export interface RevertFile {
    version: 1;
    issue: string;
    baseRef: string;
    base: string;
    head: string;
    criteriaHash: string;
    allowUncovered: boolean;
    maxRuns: number;
    changedSourceFiles: string[];
    runs: RevertRun[];
    criteria: RevertCriterion[];
}
/** A criterion line carrying this marker was already true before the PR. */
export declare const PRE_MARKER = "{pre}";
export declare const hasPreMarker: (text: string) => boolean;
/**
 * A criterion is "already true before this change" when its proof line has the `pre` token in the
 * leading block (`{#id E3 pre}`, parsed into `criterion.pre`), or, for older proof files, a bare
 * `{pre}` marker anywhere in its text.
 */
export declare const isPre: (c: {
    pre?: boolean;
    text: string;
}) => boolean;
export interface Allow {
    allowPreexisting?: boolean;
    allowUncovered?: boolean;
    allowSurvivors?: boolean;
}
export interface Finding {
    /** The criterion the finding is about. Absent for a stale or unreadable file. */
    id?: string;
    message: string;
}
/** Everything the gate must object to in this proof file's diff and revert results. */
export declare function techniqueFindings(dir: string, proof: ProofFile, allow?: Allow): Promise<Finding[]>;
/** Marks every criterion the diff or revert results object to as failed in the ledger. */
export declare function applyTechniques(ledger: Ledger, dir: string, proof: ProofFile): Promise<Ledger>;
