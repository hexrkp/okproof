export type TamperKind = 'test-removed' | 'skip-added' | 'only-added' | 'snapshot-changed' | 'exit-shortcut' | 'assertions-removed' | 'too-many-files';
export interface TamperFinding {
    kind: TamperKind;
    /** error: fails the gate unless a reviewer allows it. warn: shown, never fails. */
    severity: 'error' | 'warn';
    file: string;
    line?: number;
    text: string;
}
export declare const TEST_CHANGE_OVERRIDE_LABEL = "okproof-test-change";
export interface DiffLine {
    line: number;
    text: string;
}
export interface FileDiff {
    /** The path at HEAD, or at the base for a deleted file. */
    path: string;
    added: boolean;
    deleted: boolean;
    removed: DiffLine[];
    addedLines: DiffLine[];
}
/** Parses the output of `git diff -U0`. Content lines are told from headers by counting the hunk's lines. */
export declare function parseDiff(text: string): FileDiff[];
/**
 * Which characters of a line are code: false for the inside of a string or template literal, and for a trailing comment
 * (// ... or a # that starts a word). A marker such as test.skip( inside a string is data (a fixture in a test of a tool
 * like this one), not a skipped test. One pass over the line, linear in its length. Line-based: a template literal that
 * began on an earlier line is not known to be open, which is a stated limit.
 */
export declare function codeMask(line: string): Uint8Array;
export declare function skipMarker(line: string): string | undefined;
export declare function onlyMarker(line: string): string | undefined;
export declare function exitShortcut(line: string): string | undefined;
/** How many assertion-looking tokens the code part of a line holds (a heuristic; only the difference between removed and added matters). */
export declare function assertionCount(line: string): number;
/**
 * The title of a test declared on this line: JavaScript and TypeScript (test('title', ...), it("title", ...)),
 * Python (def test_name) and Go (func TestName). Undefined for anything else.
 */
export declare function declaredTitle(line: string): string | undefined;
export declare function isSnapshotPath(path: string): boolean;
/** Findings for a parsed diff. Pure: the tests drive this directly. */
export declare function tamperFindings(diffs: FileDiff[]): {
    findings: TamperFinding[];
    more: number;
};
/** Runs the check for `root`: the diff from `baseSha` to HEAD. */
export declare function tamperCheck(root: string, baseSha: string): {
    findings: TamperFinding[];
    more: number;
};
export declare function describeTamper(f: TamperFinding): string;
/** Problems for the gate: every error finding, unless a person has allowed the test changes. */
export declare function tamperProblems(findings: TamperFinding[]): string[];
