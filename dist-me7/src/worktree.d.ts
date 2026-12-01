import type { TestOutcome } from './ledger.js';
/** Runs git with an argument array (never a shell). Throws with git's own message on failure. */
export declare function git(args: string[], cwd: string): string;
export declare function gitAvailable(): boolean;
export declare function repoRoot(cwd: string): string;
export interface Revisions {
    baseRef: string;
    /** merge-base of the base ref and HEAD: what the base side is run at. */
    baseSha: string;
    headSha: string;
}
/** Resolves the base ref (default origin/main, falling back to main) to its merge-base with HEAD. */
export declare function resolveRevisions(root: string, ref: string | undefined): Revisions;
/** Plain string checks, no regular expressions. */
export declare function isTestFile(path: string): boolean;
/** A changed file that can change behaviour: not a test, proof file, doc, asset or lockfile. */
export declare function isSourceFile(path: string): boolean;
export interface Change {
    /** A (added at HEAD), D (deleted at HEAD) or M (anything else). */
    status: 'A' | 'D' | 'M';
    path: string;
}
/** Files that differ between two commits, with no rename detection. */
export declare function changedFiles(root: string, from: string, to: string): Change[];
/** Test files that differ from the base in the working tree (committed, staged, unstaged or untracked). */
export declare function currentTestFiles(root: string, baseSha: string): string[];
/** Tracked source files with uncommitted changes (they are not part of what HEAD proves). */
export declare function uncommittedSourceFiles(root: string): string[];
/**
 * Checks out `sha` in a temporary detached worktree, calls `fn`, then always
 * removes the worktree. The repository's node_modules is linked in (not copied)
 * so the test command can find its dependencies.
 */
export declare function withWorktree<T>(root: string, sha: string, fn: (tree: string) => Promise<T>): Promise<T>;
/**
 * True when no existing component of `rel` under `tree` is a symbolic link. A pull request can commit a symlink (a file or
 * a folder) that points outside the worktree; reading or writing through it would touch files outside it. A component that
 * does not exist yet is fine: nothing below it exists either.
 */
export declare function noSymlinkPath(tree: string, rel: string): Promise<boolean>;
/** Puts the current proof folder and test files into a worktree, so only the code differs between sides. */
export declare function overlay(root: string, tree: string, proofDirRel: string, tests: string[]): Promise<void>;
/** The results path relative to the repository root. Throws if it points outside. */
export declare function resultsRelative(root: string, cwd: string, results: string): string;
export interface RunResult {
    exitCode: number | null;
    timedOut: boolean;
    outputTail: string;
}
/**
 * Runs the user's own test command through the shell. `command` is the user's
 * text and is passed whole; okproof-controlled values travel only through the
 * environment (OKPROOF_SIDE), never inside the command string.
 */
export declare function runShell(command: string, cwd: string, side: string, timeoutMs: number): Promise<RunResult>;
/** Parses a results file; JUnit unless the format says CTRF (or the file looks like JSON). */
export declare function parseOutcomes(text: string, file: string, format: string | undefined): TestOutcome[];
export interface SideRun {
    run: RunResult;
    /** Undefined when the command wrote no readable results file. */
    outcomes?: TestOutcome[];
    problem?: string;
}
/** Deletes any old results file, runs the command in `tree`, and reads what it wrote. */
export declare function runTests(tree: string, command: string, resultsRel: string, side: string, timeoutMs: number, format: string | undefined): Promise<SideRun>;
export declare const lastLines: (s: string, n?: number) => string;
/**
 * The real, long-form path (resolves Windows 8.3 short names like RUNNER~1 and
 * symlinks) so "is this inside the repo?" compares like with like. For a path that
 * doesn't exist yet, the nearest folder that does exist is resolved and the missing
 * segments are appended, however many levels are missing.
 */
export declare function realOrResolved(p: string): string;
