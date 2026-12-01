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

/** Create or overwrite a regular file, never through a symbolic link at the leaf (or below `root`). */
export async function safeWriteFile(path: string, data: string, options: SafeWriteOptions = {}): Promise<void> {
  if (options.root !== undefined) await assertNoSymlinkDirs(options.root, path);
  await assertWritableLeaf(path);
  const nofollow = (constants as { O_NOFOLLOW?: number }).O_NOFOLLOW ?? 0;
  const flags = constants.O_WRONLY | constants.O_CREAT | nofollow | (options.exclusive ? constants.O_EXCL : constants.O_TRUNC);
  const fh = await open(path, flags, 0o644);
  try {
    await fh.writeFile(data, 'utf8');
  } finally {
    await fh.close();
  }
}

