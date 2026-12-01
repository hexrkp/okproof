export interface TableSpec {
    /** Only the first table under a heading with this text (case-insensitive). Absent: the first table in the body. */
    heading?: string;
    /** Header text of the column holding the case id (case-insensitive). */
    idCol: string;
    /** Header text of the column holding the criterion text. */
    textCol: string;
}
/**
 * Splits one table row into trimmed cells. As in GitHub Flavored Markdown the outer pipes are optional, `\|` is a
 * literal pipe inside a cell, and `\\` is a literal backslash (so a `|` after two backslashes is a delimiter again).
 * A line with no pipe is not a row.
 */
export declare function splitRow(line: string): string[] | undefined;
/**
 * A case id as a stable criterion id: lower case letters, digits and hyphens. An id that is only digits gets a
 * `case-` prefix, because a numeric stable id could be mistaken for a position and is refused by the proof parser.
 * Undefined when nothing usable is left.
 */
export declare function caseIdToStableId(raw: string): string | undefined;
/**
 * For each line: true when it is a fence marker or inside a fenced code block. A fence closes only with the same
 * character, at least as many of them, and nothing else on the line (as in CommonMark); an unclosed fence runs to the end.
 */
export declare function fenceMask(lines: string[]): boolean[];
/**
 * The criteria in one table, as the checkbox lines `okproof sync` already understands:
 * `- [ ] {#<case id>} <text>`. Throws a plain message when the table or a column is missing,
 * or two rows share an id. Headings and tables inside code fences are ignored.
 */
export declare function tableCriteriaBody(body: string, spec: TableSpec): string;
