// Parses a proof file: .okproof/<issue>.md
//
//   ## #142 Pro upgrade
//   - [ ] A member can upgrade the workspace to Pro from Billing
//   - [ ] Invoice preview shows a prorated amount
//
// Each "- [ ]" line is one acceptance criterion with id "<issue>.<n>", e.g. "142.1".
// A line may carry a stable id, which does not move when criteria are added or removed:
//   - [ ] {#login} A user can sign in        -> id "142.login"
// A line may start with one {...} block of space-separated tokens:
//   - [ ] {#pay E3} Payments are charged once  -> id "142.pay", requires evidence level E3
//   #id a stable id · E0..E4 the evidence level this criterion requires · pre reserved: it already held before the change
// A test claims a criterion by putting "[okproof:142.1]" or "[okproof:142.login]" in its title.

import { constants } from 'node:fs';
import { lstat, open, type FileHandle } from 'node:fs/promises';

/** Largest proof file read from a folder (bytes). A real proof file is a few KB. */
export const MAX_PROOF_BYTES = 2 * 1024 * 1024;
/** Largest ledger or other JSON file read from a proof folder (bytes). */
export const MAX_JSON_BYTES = 50 * 1024 * 1024;

type FileRead = { text: string } | { skipped: string };

/** Reads at most cap + 1 bytes from an open handle; the cap is enforced on bytes actually read, not on the reported size. */
async function readHandleCapped(fh: FileHandle, cap: number): Promise<FileRead> {
  const buf = Buffer.allocUnsafe(Math.min(cap, 1 << 20) + 1);
  const chunks: Buffer[] = [];
  let total = 0;
  while (total <= cap) {
    const want = Math.min(buf.length, cap + 1 - total);
    const { bytesRead } = await fh.read(buf, 0, want, null);
    if (bytesRead === 0) break;
    chunks.push(Buffer.from(buf.subarray(0, bytesRead)));
    total += bytesRead;
  }
  if (total > cap) return { skipped: `is larger than ${cap} bytes` };
  return { text: Buffer.concat(chunks, total).toString('utf8') };
}

/**
 * Reads a file that must be a regular file (not a symlink, so a pull request cannot point one at a file outside the
 * folder) of at most `cap` bytes. The file is opened once, without following a link where the platform allows it, and
 * every check is made on the open handle, so nothing is decided about the path and then done to a different file. Where
 * O_NOFOLLOW does not exist (Windows) the handle's identity is compared with what lstat reports for the path afterwards.
 * Anything that is not a small regular file gives `skipped`.
 */
export async function readRegularFileCapped(path: string, cap: number): Promise<FileRead> {
  let fh: FileHandle;
  try {
    fh = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ELOOP') return { skipped: 'is a symlink' };
    throw e;
  }
  try {
    const st = await fh.stat();
    if (!st.isFile()) return { skipped: 'is not a regular file' };
    if (st.size > cap) return { skipped: `is larger than ${cap} bytes` };
    const named = await lstat(path);
    if (named.isSymbolicLink()) return { skipped: 'is a symlink' };
    if (named.ino !== 0 && st.ino !== 0 && (named.ino !== st.ino || named.dev !== st.dev)) return { skipped: 'changed while it was being opened' };
    return await readHandleCapped(fh, cap);
  } finally {
    await fh.close();
  }
}

/** Like readRegularFileCapped but follows a link the caller named on purpose (a report input the user passed). Still a regular file, still capped, checked on the open handle. */
export async function readFileCapped(path: string, cap: number): Promise<FileRead> {
  const fh = await open(path, constants.O_RDONLY);
  try {
    const st = await fh.stat();
    if (!st.isFile()) return { skipped: 'is not a regular file' };
    if (st.size > cap) return { skipped: `is larger than ${cap} bytes` };
    return await readHandleCapped(fh, cap);
  } finally {
    await fh.close();
  }
}

/** A proof file from a folder listing: regular file, no larger than MAX_PROOF_BYTES. Anything else gives `skipped` with the reason. */
export function readProofFileSafe(path: string): Promise<{ text: string } | { skipped: string }> {
  return readRegularFileCapped(path, MAX_PROOF_BYTES);
}

/** A ledger or other JSON file from a proof folder: regular file, no larger than MAX_JSON_BYTES. */
export function readJsonFileSafe(path: string): Promise<{ text: string } | { skipped: string }> {
  return readRegularFileCapped(path, MAX_JSON_BYTES);
}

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

// Heading and checkbox-item detection are plain string scans: the regular expressions they replace
// (a heading `^##\s+#?([\w-]+)\s*(.*)$` and an item `^\s*[-*]\s+\[[ xX]\]\s+(.+?)\s*$`) backtrack polynomially on
// long runs of white space. Both functions accept exactly what those expressions accepted (test/proof-scan.test.ts).

/** JavaScript's \s: the characters a regular expression treats as white space. */
function isSpace(code: number): boolean {
  return (
    code === 0x20 || (code >= 0x09 && code <= 0x0d) || code === 0xa0 || code === 0x1680 || (code >= 0x2000 && code <= 0x200a) ||
    code === 0x2028 || code === 0x2029 || code === 0x202f || code === 0x205f || code === 0x3000 || code === 0xfeff
  );
}

/** The characters "." does not match. */
function isTerminator(code: number): boolean {
  return code === 0x0a || code === 0x0d || code === 0x2028 || code === 0x2029;
}

function isIdChar(code: number): boolean {
  return (code >= 0x30 && code <= 0x39) || (code >= 0x41 && code <= 0x5a) || (code >= 0x61 && code <= 0x7a) || code === 0x5f || code === 0x2d;
}

function skipSpace(line: string, from: number): number {
  let i = from;
  while (i < line.length && isSpace(line.charCodeAt(i))) i++;
  return i;
}

/** `## #142 Title` (the `#` is optional): the issue id and the rest of the line, or undefined. */
export function matchHeading(line: string): { id: string; rest: string } | undefined {
  if (!line.startsWith('##')) return undefined;
  let i = skipSpace(line, 2);
  if (i === 2) return undefined; // at least one white-space character after the hashes
  if (line.charCodeAt(i) === 0x23) i++;
  const idStart = i;
  while (i < line.length && isIdChar(line.charCodeAt(i))) i++;
  if (i === idStart) return undefined;
  const id = line.slice(idStart, i);
  const rest = line.slice(skipSpace(line, i));
  for (let k = 0; k < rest.length; k++) if (isTerminator(rest.charCodeAt(k))) return undefined;
  return { id, rest };
}

/** `- [ ] text`, `- [x] text` or `* [ ] text` with any leading white space: the text, or undefined. */
export function matchItem(line: string): string | undefined {
  let i = skipSpace(line, 0);
  const bullet = line.charCodeAt(i);
  if (bullet !== 0x2d && bullet !== 0x2a) return undefined;
  i++;
  const afterBullet = skipSpace(line, i);
  if (afterBullet === i) return undefined;
  i = afterBullet;
  if (line.charCodeAt(i) !== 0x5b) return undefined;
  const mark = line.charCodeAt(i + 1);
  if (mark !== 0x20 && mark !== 0x78 && mark !== 0x58) return undefined;
  if (line.charCodeAt(i + 2) !== 0x5d) return undefined;
  i += 3;
  const runEnd = skipSpace(line, i);
  if (runEnd === i) return undefined; // at least one white-space character before the text
  if (runEnd === line.length) {
    // Only white space follows. The text is at least one character, so it takes the last non-terminator
    // character of the run and leaves one white-space character as the separator.
    for (let j = runEnd - 1; j > i; j--) if (!isTerminator(line.charCodeAt(j))) return line[j];
    return undefined;
  }
  let end = line.length;
  while (isSpace(line.charCodeAt(end - 1))) end--;
  const text = line.slice(runEnd, end);
  for (let k = 0; k < text.length; k++) if (isTerminator(text.charCodeAt(k))) return undefined;
  return text;
}

const STABLE_ID = /^[a-z0-9-]+$/;

export interface CriterionFlags {
  id?: string;
  /** Required evidence level 0-4, when the line names one. */
  level?: number;
  pre?: boolean;
  text: string;
}

/** True for a token that looks like an evidence level: E followed by digits (any case). */
const isLevelLike = (t: string): boolean => t.length >= 2 && (t[0] === 'E' || t[0] === 'e') && [...t.slice(1)].every((ch) => ch >= '0' && ch <= '9');

/**
 * Splits a leading `{...}` block off a criterion line. Tokens are separated by
 * spaces: `#id`, `E0`..`E4`, `pre`. A block with no recognised token (for
 * example `{JSON} is valid`) is plain text. Once any token is recognised, an
 * unknown, malformed or repeated token throws, so a typo such as `{E7}` or `{e3}`
 * is never silently ignored. Linear: one indexOf, one split.
 */
export function splitCriterionFlags(raw: string): CriterionFlags {
  if (!raw.startsWith('{')) return { text: raw };
  const close = raw.indexOf('}');
  if (close < 0) return { text: raw };
  const block = raw.slice(1, close);
  const tokens = block.split(/\s+/).filter((t) => t !== '');
  const recognised = (t: string): boolean => t.startsWith('#') || isLevelLike(t) || t === 'pre';
  if (!tokens.some(recognised)) return { text: raw };
  const out: CriterionFlags = { text: '' };
  for (const t of tokens) {
    if (t.startsWith('#')) {
      const id = t.slice(1);
      if (out.id !== undefined) throw new Error(`Criterion line has more than one id ("{#${out.id}}" and "{#${id}}").`);
      if (!STABLE_ID.test(id)) throw new Error(`Criterion id "{#${id}}" must use only a-z, 0-9 and "-", e.g. {#sign-in}.`);
      if (/^\d+$/.test(id)) throw new Error(`Criterion id "{#${id}}" must contain a letter, or it could be mistaken for a position.`);
      out.id = id;
    } else if (isLevelLike(t)) {
      const n = Number(t.slice(1));
      if (t[0] !== 'E' || t.length > 2 || n > 4) throw new Error(`Evidence level "${t}" must be one of E0, E1, E2, E3, E4.`);
      if (out.level !== undefined) throw new Error(`Criterion line names more than one evidence level (E${out.level} and ${t}).`);
      out.level = n;
    } else if (t === 'pre') {
      out.pre = true;
    } else {
      throw new Error(`Unknown token "${t}" in "{${block}}". Use #id, E0-E4 or pre, separated by spaces.`);
    }
  }
  out.text = raw.slice(close + 1).trim();
  if (out.text === '') throw new Error(`Criterion {${block}} has no text after its tokens.`);
  return out;
}

/** Splits a leading `{#id}` (or `{#id E3 pre}`) off a criterion line. Throws on an invalid id or no text. */
export function splitStableId(raw: string): { id?: string; text: string } {
  const f = splitCriterionFlags(raw);
  return f.id === undefined ? { text: f.text } : { id: f.id, text: f.text };
}

/** Renders flags back to their `{...} ` prefix ('' when there are none). */
export function formatCriterionFlags(f: { id?: string; level?: number; pre?: boolean }): string {
  const t = [f.id ? `#${f.id}` : '', f.level !== undefined ? `E${f.level}` : '', f.pre ? 'pre' : ''].filter(Boolean);
  return t.length ? `{${t.join(' ')}} ` : '';
}

/** Splits trailing {verify} / {placeholder} flags off a heading title. Plain string scan. */
export function splitHeadingFlags(raw: string): { title: string; requireVerify: boolean; placeholder: boolean } {
  let title = raw.trim();
  let requireVerify = false;
  let placeholder = false;
  for (;;) {
    if (title.endsWith('{verify}')) requireVerify = true;
    else if (title.endsWith('{placeholder}')) placeholder = true;
    else break;
    title = title.slice(0, title.lastIndexOf('{')).trimEnd();
  }
  return { title, requireVerify, placeholder };
}

/** A code-fence marker line (up to 3 spaces, then 3 or more backticks or tildes), parsed without a regex. */
function fenceMarker(line: string): { ch: string; len: number } | undefined {
  let i = 0;
  while (i < 3 && line[i] === ' ') i++;
  const ch = line[i];
  if (ch !== '`' && ch !== '~') return undefined;
  let n = 0;
  while (line[i + n] === ch) n++;
  return n >= 3 ? { ch, len: n } : undefined;
}

/** True when a heading line writes the issue with its hash: `## #142 ...` (as opposed to a plain section title). */
function headingHasHash(line: string): boolean {
  return line.charCodeAt(skipSpace(line, 2)) === 0x23;
}

/** True for any level-2 heading line (`## ...`, not `###`), whether or not it reads as `## #<id>`. */
function isLevel2Heading(line: string): boolean {
  let at = 0;
  while (at < 3 && line.charCodeAt(at) === 32) at++; // Markdown allows up to three spaces before the hashes (four is a code block)
  return line.startsWith('##', at) && isSpace(line.charCodeAt(at + 2));
}

export function parseProof(source: string): ProofFile {
  let issue = '';
  let title = '';
  let requireVerify = false;
  let placeholder = false;
  const criteria: Criterion[] = [];
  let fence: { ch: string; len: number } | undefined;
  // The latest level-2 heading after the issue heading; checkboxes under it would silently join the first issue.
  let extra: { line: number; text: string } | undefined;
  const lines = source.split(/\r?\n/);
  for (let n = 0; n < lines.length; n++) {
    const line = lines[n];
    // Lines inside a fenced code block are examples, not criteria or headings.
    const marker = fenceMarker(line);
    if (fence) {
      if (marker && marker.ch === fence.ch && marker.len >= fence.len && line.trim() === marker.ch.repeat(marker.len)) fence = undefined;
      continue;
    }
    if (marker) {
      fence = marker;
      continue;
    }
    const heading = matchHeading(line);
    if (heading && issue && headingHasHash(line)) {
      throw new Error(`Proof file for #${issue} has a second issue heading "## #${heading.id}". One proof file covers one issue; put the other issue in its own file.`);
    }
    if (issue && isLevel2Heading(line)) extra = { line: n + 1, text: line.trimStart().slice(2).trim() };
    if (heading && !issue) {
      issue = heading.id;
      ({ title, requireVerify, placeholder } = splitHeadingFlags(heading.rest));
      continue;
    }
    const itemText = matchItem(line);
    if (itemText !== undefined) {
      if (!issue) throw new Error('Proof file needs a "## #<issue> <title>" heading before its criteria.');
      if (extra) {
        throw new Error(
          `Proof file for #${issue} has checkboxes under a second "##" heading, line ${extra.line}: "## ${extra.text}". They would silently count as criteria of #${issue}. ` +
            `Write "## #<id> Title" for another issue (in its own file), turn them into plain list items without brackets, or move them under the "## #${issue}" heading.`,
        );
      }
      const index = criteria.length + 1;
      const { id: stableId, level, pre, text } = splitCriterionFlags(itemText);
      const id = `${issue}.${stableId ?? index}`;
      if (stableId && criteria.some((c) => c.stableId === stableId)) throw new Error(`Proof file for #${issue} has a duplicate criterion id "${stableId}".`);
      criteria.push({ id, issue, index, text, ...(stableId ? { stableId } : {}), ...(level !== undefined ? { level } : {}), ...(pre ? { pre } : {}) });
    }
  }
  if (!issue) throw new Error('Proof file has no "## #<issue> <title>" heading.');
  if (criteria.length === 0) throw new Error(`Proof file for #${issue} lists no "- [ ]" criteria.`);
  return { issue, title, criteria, ...(requireVerify ? { requireVerify } : {}), ...(placeholder ? { placeholder } : {}) };
}

// A tag may carry a 4-hex text hash, [okproof:142.3#a1b2] (see taghash.ts); both forms claim the criterion.
const TAG = /\[okproof:([\w-]+\.[a-z0-9-]+)(?:#[0-9a-f]{4})?\]/g;

/** Criterion ids a test title claims, e.g. "upgrade works [okproof:142.1]". */
export function claimedCriteria(testTitle: string): string[] {
  return [...testTitle.matchAll(TAG)].map((m) => m[1]);
}

/** Checkbox lines ("- [ ]" / "- [x]") in an issue body, whitespace-normalised. */
export function issueBodyCriteria(body: string): string[] {
  const out: string[] = [];
  for (const line of body.split(/\r?\n/)) {
    const itemText = matchItem(line);
    if (itemText !== undefined) out.push(splitStableId(itemText.replace(/\s+/g, ' ')).text);
  }
  return out;
}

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
export function compareToIssueBody(proof: ProofFile, body: string, scan: (body: string) => string[] = issueBodyCriteria): CriteriaDrift {
  const issue = scan(body);
  const mine = proof.criteria.map((c) => c.text.replace(/\s+/g, ' '));
  return {
    onlyInIssue: issue.filter((t) => !mine.includes(t)),
    onlyInProof: mine.filter((t) => !issue.includes(t)),
  };
}
