/** Throws when `path` exists and is a symbolic link or anything other than a regular file. A missing path is fine. */
export declare function assertWritableLeaf(path: string): Promise<void>;
/**
 * Throws when a directory component of `abs` below `root` (the ones okproof would create or write into) is a
 * symbolic link or not a directory. Components that do not exist yet are fine.
 */
export declare function assertNoSymlinkDirs(root: string, abs: string): Promise<void>;
export interface SafeWriteOptions {
    /** Also refuse symbolic-link directories between this root and the file. */
    root?: string;
    /** Fail when the file already exists (O_EXCL). */
    exclusive?: boolean;
}
/**
 * Create or overwrite a regular file, never through a symbolic link at the leaf (or below `root`). The file is opened once
 * (O_NOFOLLOW where the platform has it, no truncation), checked on the open handle, and only then truncated and written, so
 * nothing is decided about the path and then done to a different file. Without O_NOFOLLOW the handle's identity is compared
 * with lstat's before anything is truncated.
 */
export declare function safeWriteFile(path: string, data: string, options?: SafeWriteOptions): Promise<void>;
