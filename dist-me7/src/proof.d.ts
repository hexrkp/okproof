/** Largest proof file read from a folder (bytes). A real proof file is a few KB. */
export declare const MAX_PROOF_BYTES: number;
/** Largest ledger or other JSON file read from a proof folder (bytes). */
export declare const MAX_JSON_BYTES: number;
type FileRead = {
    text: string;
} | {
    skipped: string;
};
/**
 * Reads a file that must be a regular file (not a symlink, so a pull request cannot point one at a file outside the
 * folder) of at most `cap` bytes. The file is opened once, without following a link where the platform allows it, and
 * every check is made on the open handle, so nothing is decided about the path and then done to a different file. Where
 * O_NOFOLLOW does not exist (Windows) the handle's identity is compared with what lstat reports for the path afterwards.
 * Anything that is not a small regular file gives `skipped`.
 */
export declare function readRegularFileCapped(path: string, cap: number): Promise<FileRead>;
/** Like readRegularFileCapped but follows a link the caller named on purpose (a report input the user passed). Still a regular file, still capped, checked on the open handle. */
export declare function readFileCapped(path: string, cap: number): Promise<FileRead>;
/** A proof file from a folder listing: regular file, no larger than MAX_PROOF_BYTES. Anything else gives `skipped` with the reason. */
export declare function readProofFileSafe(path: string): Promise<{
    text: string;
} | {
    skipped: string;
}>;
/** A ledger or other JSON file from a proof folder: regular file, no larger than MAX_JSON_BYTES. */
export declare function readJsonFileSafe(path: string): Promise<{
    text: string;
} | {
    skipped: string;
}>;
export interface Criterion {
    id: string;
    issue: string;
    /** Position among the criteria (1-based). The id is built from it unless there is a stable id. */
    index: number;
    text: string;
    /** The `{#id}` the line carries, if any. */
    stableId?: string;
    /** Evidence level this line requires (`{E3}`, 0-4). Absent: the gate's minimum level applies. */
    level?: number;
    /** The line carries the `pre` token. */
    pre?: boolean;
}
export interface ProofFile {
    issue: string;
    title: string;
    criteria: Criterion[];
    /** Heading flag {verify}: the gate fails unless verify-<issue>.json exists. */
    requireVerify?: boolean;
    /** Heading flag {placeholder}: the example file written by okproof init; the gate fails until it is edited. */
    placeholder?: boolean;
}
/** `## #142 Title` (the `#` is optional): the issue id and the rest of the line, or undefined. */
export declare function matchHeading(line: string): {
    id: string;
    rest: string;
} | undefined;
/** `- [ ] text`, `- [x] text` or `* [ ] text` with any leading white space: the text, or undefined. */
export declare function matchItem(line: string): string | undefined;
export interface CriterionFlags {
    id?: string;
    /** Required evidence level 0-4, when the line names one. */
    level?: number;
    pre?: boolean;
    text: string;
}
/**
 * Splits a leading `{...}` block off a criterion line. Tokens are separated by
 * spaces: `#id`, `E0`..`E4`, `pre`. A block with no recognised token (for
 * example `{JSON} is valid`) is plain text. Once any token is recognised, an
 * unknown, malformed or repeated token throws, so a typo such as `{E7}` or `{e3}`
 * is never silently ignored. Linear: one indexOf, one split.
 */
export declare function splitCriterionFlags(raw: string): CriterionFlags;
/** Splits a leading `{#id}` (or `{#id E3 pre}`) off a criterion line. Throws on an invalid id or no text. */
export declare function splitStableId(raw: string): {
    id?: string;
    text: string;
};
/** Renders flags back to their `{...} ` prefix ('' when there are none). */
export declare function formatCriterionFlags(f: {
    id?: string;
    level?: number;
    pre?: boolean;
}): string;
/** Splits trailing {verify} / {placeholder} flags off a heading title. Plain string scan. */
export declare function splitHeadingFlags(raw: string): {
    title: string;
    requireVerify: boolean;
    placeholder: boolean;
};
export declare function parseProof(source: string): ProofFile;
/** Criterion ids a test title claims, e.g. "upgrade works [okproof:142.1]". */
export declare function claimedCriteria(testTitle: string): string[];
/** Checkbox lines ("- [ ]" / "- [x]") in an issue body, whitespace-normalised. */
export declare function issueBodyCriteria(body: string): string[];
export interface CriteriaDrift {
    /** In the issue body but not in the proof file. */
    onlyInIssue: string[];
    /** In the proof file but not in the issue body. */
    onlyInProof: string[];
}
/**
 * Compares a proof file's criteria with an issue body's checkboxes (order ignored). The default scan reads every
 * checkbox line; `okproof check --issue-body` passes the same scanner `okproof sync` uses (code fences skipped, an
 * "Acceptance criteria" section honoured), so both commands agree on what the issue asks for.
 */
export declare function compareToIssueBody(proof: ProofFile, body: string, scan?: (body: string) => string[]): CriteriaDrift;
export {};
