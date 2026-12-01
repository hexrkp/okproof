export interface Provenance {
    updatedAt?: string;
    /** Digest of the issue criteria at sync time. */
    issueSha256?: string;
    /** Digest of the proof file content (marker line excluded) at sync time. */
    proofSha256?: string;
}
/** Digest of what an issue asks for: its title and its criteria text, in order, whitespace-normalised. */
export declare function issueDigest(title: string, criteria: string[]): string;
/** Digest of a proof file with the provenance line removed and line endings normalised. */
export declare function proofDigest(text: string): string;
/** `text` without its provenance line (all of it when there is none). */
export declare function withoutMarker(text: string): string;
export declare function formatMarker(p: Provenance): string;
/** The provenance recorded in a proof file, or undefined when there is no (well-formed) line. */
export declare function parseMarker(text: string): Provenance | undefined;
export type DriftCause = 'issue' | 'local' | 'both' | 'neither' | 'unrecorded';
/**
 * Why a proof file differs from its issue. Call it only when it does differ.
 *   issue       the issue changed since the sync; the file is as synced
 *   local       the file was edited since the sync; the issue is as synced
 *   both        both moved
 *   neither     both digests match the record, yet they disagree (a hand-edited record)
 *   unrecorded  the file carries no record, so the cause cannot be told
 */
export declare function driftCause(recorded: Provenance | undefined, now: {
    issueSha256: string;
    proofSha256: string;
}): DriftCause;
export declare function describeDrift(cause: DriftCause, issue: number): string;
