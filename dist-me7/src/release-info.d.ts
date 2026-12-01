export declare const RELEASE_COMMIT = "__OKPROOF_RELEASE_COMMIT__";
/** The package's version, read from the package.json that ships next to dist/. */
export declare function packageVersion(): string;
/** The stamped release commit, or undefined while the placeholder is still in place (any non-SHA value). */
export declare function releaseCommit(raw?: string): string | undefined;
export interface ActionRef {
    /** Value for a workflow `uses:` key, without the key. */
    uses: string;
    /** YAML comment lines (each starts with "#") to put above the step; empty when the ref is pinned. */
    comments: string[];
    pinned: boolean;
}
/** How a generated workflow should reference the okproof Action. Pure: tests pass the inputs. */
export declare function okproofActionRef(opts?: {
    commit?: string;
    version?: string;
}): ActionRef;
/** The exact-version npx invocation init writes into agent files, e.g. "npx okproof@0.3.0". */
export declare function pinnedNpx(version?: string): string;
