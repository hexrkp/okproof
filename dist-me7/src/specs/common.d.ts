export interface SpecCriterion {
    id: string;
    text: string;
}
export type Block = {
    kind: 'heading';
    level: number;
    text: string;
    line: number;
} | {
    kind: 'item';
    ordered: boolean;
    indent: number;
    text: string;
    line: number;
} | {
    kind: 'para';
    text: string;
    line: number;
};
/** Longest slug kept for one name; a longer name is cut at a hyphen so an id stays readable. */
export declare const MAX_SLUG = 48;
/** Collapses every whitespace run to one space and trims. */
export declare function norm(s: string): string;
/** Removes the bold markers (`**`), which the spec formats put around keywords and ids. */
export declare function plain(s: string): string;
/**
 * One line with its HTML comments taken out. `inComment` says whether a comment from an earlier line is still open.
 * A comment is not content: a commented-out "MUST" line is not a requirement. Linear: each character is looked at once.
 */
export declare function withoutComments(raw: string, inComment: boolean): {
    text: string;
    inComment: boolean;
};
/**
 * The structure of a markdown text outside code fences: headings, list items and plain lines, in order. An item
 * absorbs the indented lines that directly follow it (a wrapped sentence); every plain line is its own block, so
 * requirements written one per line stay separate. Blank lines end an item.
 */
export declare function blocks(text: string): Block[];
/** True when `s` has `word` (upper case, compared ignoring case) as a whole word: not inside a longer run of letters or digits. */
export declare function hasWord(s: string, word: string): boolean;
/** Index of the first whole-word match of `word` (case-insensitive) at or after `from`, or -1. Linear: the scan never goes back. */
export declare function indexOfWord(s: string, word: string, from?: number): number;
/** True when `s` starts with `word` (case-insensitive) as a whole word. */
export declare function startsWithWord(s: string, word: string): boolean;
/** A name as a slug: lower-case letters, digits and hyphens, cut at MAX_SLUG characters (at a hyphen when possible). '' when nothing is left. */
export declare function slug(raw: string): string;
/** Gives `id` a letter, which the proof parser requires: an id with only digits and hyphens gets `<prefix>-` in front. */
export declare function withLetter(id: string, prefix: string): string;
/** A stable id from a written id such as `LOGIN-2` or `3.1`: lower case, with a letter. Undefined when nothing usable is left. */
export declare function idFrom(raw: string, prefix: string): string | undefined;
