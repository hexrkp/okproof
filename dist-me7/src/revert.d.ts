import { type ProofFile } from './proof.js';
import { type Change } from './worktree.js';
import type { RevertFile } from './techniques.js';
export interface RevertOptions {
    test: string;
    results: string;
    format?: string;
    base?: string;
    dir?: string;
    issue?: string;
    allowUncovered?: boolean;
    /** Most per-file (or per-group) revert runs. Default 20. */
    maxRuns?: number;
    timeoutSec?: number;
    cwd?: string;
    log?: (line: string) => void;
}
export interface RevertResult {
    ok: boolean;
    files: string[];
    lines: string[];
    written: RevertFile[];
}
export interface Group {
    label: string;
    files: Change[];
}
/**
 * One group per file while there are at most `max` files. Beyond that, files
 * are grouped by directory, as deep as still fits in `max` groups, and finally
 * all in one.
 */
export declare function groupFiles(files: Change[], max: number): Group[];
export declare function revertFile(tree: string, baseSha: string, f: Change): Promise<void>;
export declare function restoreFile(tree: string, headSha: string, f: Change): Promise<void>;
export declare function proofsIn(dir: string, issue: string | undefined): Promise<ProofFile[]>;
export declare function runRevertCheck(opts: RevertOptions): Promise<RevertResult>;
