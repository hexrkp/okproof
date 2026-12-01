/** A full snapshot is sent at least this often, so the model never drifts far from the real page. */
export declare const FULL_EVERY = 5;
export interface SnapshotDiff {
    /** Ready to send. Empty when the two snapshots are identical. */
    text: string;
    added: number;
    removed: number;
}
/**
 * Line-based diff of `prev` to `next`: lines added and removed, each with `context`
 * unchanged lines around it; runs of other unchanged lines collapse into one "…" line.
 * Returns undefined when the changed region is too large to diff cheaply (send a full snapshot).
 * Linear in the size of the common prefix and suffix, quadratic only in the changed middle, which is capped.
 */
export declare function diffSnapshots(prev: string, next: string, context?: number): SnapshotDiff | undefined;
