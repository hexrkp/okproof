// Writes that refuse to follow a symbolic link planted where okproof is about to write.
// A hostile repository can commit `ledger-1.json -> ~/.ssh/config` or `.mcp.json -> elsewhere`;
// a plain writeFile would then overwrite the target. These helpers lstat first and open
// with O_NOFOLLOW where the platform has it (the check alone has a small race window).
import { constants } from 'node:fs';
import { lstat, open } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';

/** Throws when `path` exists and is a symbolic link or anything other than a regular file. A missing path is fine. */
export async function assertWritableLeaf(path: string): Promise<void> {
  let st;
  try {
    st = await lstat(path);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw e;
  }
  if (st.isSymbolicLink()) throw new Error(`Refusing to write ${path}: it is a symbolic link. Remove it and run again.`);
  if (!st.isFile()) throw new Error(`Refusing to write ${path}: it is not a regular file.`);
}

/**
 * Throws when a directory component of `abs` below `root` (the ones okproof would create or write into) is a
 * symbolic link or not a directory. Components that do not exist yet are fine.
 */
export async function assertNoSymlinkDirs(root: string, abs: string): Promise<void> {
  const base = resolve(root);
  const rel = relative(base, resolve(abs));
  if (rel === '' || rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel)) return;
  const parts = rel.split(sep);
  parts.pop(); // the leaf is checked by assertWritableLeaf
  let cur = base;
  for (const part of parts) {
    cur = resolve(cur, part);
    let st;
    try {
      st = await lstat(cur);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw e;
    }
    if (st.isSymbolicLink()) throw new Error(`Refusing to write under ${cur}: it is a symbolic link. Remove it and run again.`);
    if (!st.isDirectory()) throw new Error(`Refusing to write under ${cur}: it is not a directory.`);
  }
}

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
export async function safeWriteFile(path: string, data: string, options: SafeWriteOptions = {}): Promise<void> {
  if (options.root !== undefined) await assertNoSymlinkDirs(options.root, path);
  const nofollow = (constants as { O_NOFOLLOW?: number }).O_NOFOLLOW ?? 0;
  const flags = constants.O_WRONLY | constants.O_CREAT | nofollow | (options.exclusive ? constants.O_EXCL : 0);
  let fh;
  try {
    fh = await open(path, flags, 0o644);
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code === 'ELOOP' || code === 'EEXIST') {
      // Explain the refusal: a link planted at the leaf, or a plain existing file when an exclusive create was asked for.
      let planted = false;
      try {
        planted = (await lstat(path)).isSymbolicLink();
      } catch {
        /* gone again: report the original error */
      }
      if (planted) throw new Error(`Refusing to write ${path}: it is a symbolic link. Remove it and run again.`);
    }
    throw e;
  }
  try {
    const st = await fh.stat();
    if (!st.isFile()) throw new Error(`Refusing to write ${path}: it is not a regular file.`);
    const named = await lstat(path);
    if (named.isSymbolicLink()) throw new Error(`Refusing to write ${path}: it is a symbolic link. Remove it and run again.`);
    if (named.ino !== 0 && st.ino !== 0 && (named.ino !== st.ino || named.dev !== st.dev)) throw new Error(`Refusing to write ${path}: it changed while it was being opened.`);
    if (!options.exclusive) await fh.truncate(0);
    await fh.writeFile(data, 'utf8');
  } finally {
    await fh.close();
  }
}

