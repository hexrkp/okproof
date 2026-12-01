import { type ProofFile } from './proof.js';
export type ChangeKind = 'added' | 'removed' | 'edited' | 'level-lowered' | 'level-raised' | 'pre-added' | 'pre-removed' | 'verify-dropped' | 'renumbered' | 'file-removed' | 'artifact-committed' | 'quarantine-changed' | 'repro-removed' | 'repro-changed';
export interface CriteriaChange {
    kind: ChangeKind;
    issue: string;
    /** The criterion id at HEAD (or at the base for removed ones). */
    id: string;
    /** The base id when it differs (renumbered). */
    fromId?: string;
    text: string;
    /** Base text, for an edit. */
    was?: string;
    detail?: string;
    /** The file for the kinds that are about a file rather than a criterion (relative to the repository root). */
    file?: string;
    /** True when the change makes the proof easier to satisfy, so a reviewer must look at it. */
    weakens: boolean;
}
/** Compares one issue's proof file at the base with the one at HEAD. `base` undefined means the file is new. */
export declare function diffProof(base: ProofFile | undefined, head: ProofFile | undefined, issue: string, minLevel?: number): CriteriaChange[];
/** Compares every proof file under `dirRel` at `baseSha` with the files now. */
export declare function diffCriteria(root: string, dirRel: string, baseSha: string, minLevel?: number): Promise<CriteriaChange[]>;
export declare function weakening(changes: CriteriaChange[]): CriteriaChange[];
/** One line per change a reviewer must read. */
export declare function describeChange(c: CriteriaChange): string;
export declare const CRITERIA_OVERRIDE_LABEL = "okproof-criteria-change";
/** Problems for the gate: every weakening change, unless a person has allowed criteria changes. */
export declare function criteriaProblems(changes: CriteriaChange[]): string[];
/**
 * verify-/diff-/revert-<n>.json added or changed since the base, quarantine.json changed, and repro/<id>.json removed or
 * changed. Adding a new repro file is allowed (okproof verify writes those to be committed). Pure file comparison.
 */
export declare function diffProofSideFiles(root: string, dirRel: string, baseSha: string): Promise<CriteriaChange[]>;
export interface CriteriaBase {
    sha: string;
    /** 'merge-base' is exact. 'tip' means this clone has no merge base (a shallow clone), so the base branch tip was used. */
    comparedAgainst: 'merge-base' | 'tip';
    /** One line for people when the comparison is against the tip. */
    note?: string;
}
/** The note printed (and put in the JSON) when the comparison is against the tip of the base ref. */
export declare function tipNote(ref: string): string;
/** The commit the criteria are compared against: the merge base with HEAD when there is one, else the ref tip (a shallow clone) with a note. */
export declare function resolveCriteriaBaseInfo(root: string, ref: string): CriteriaBase;
export declare function resolveCriteriaBase(root: string, ref: string): string;
/** Reads the proof files in a folder. Symlinks, non-regular and oversize files are skipped, each with a line in `notes`. */
export declare function readHeadProofs(dir: string, notes?: string[]): Promise<Map<string, ProofFile>>;
/**
 * Folder relative to the repository root, for git. Both sides go through their real paths: git reports the root in
 * one spelling and the folder may be given in another (on Windows runners, RUNNER~1 against runneradmin), and
 * comparing the two spellings would give a path full of `..` that finds no files.
 */
export declare function proofDirRelative(root: string, dir: string): string;
