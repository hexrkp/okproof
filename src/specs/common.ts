// Shared scanning for the spec adapters (see ./index.ts). Plain string code only: no RegExp is built from input and
// no pattern with an open-ended repeat is applied to it, so every pass is linear in the size of the text.
import { fenceMask } from '../issue-table.js';

export interface SpecCriterion {
  id: string;
  text: string;
}

export type Block =
  | { kind: 'heading'; level: number; text: string; line: number }
  | { kind: 'item'; ordered: boolean; indent: number; text: string; line: number }
  | { kind: 'para'; text: string; line: number };

/** Longest slug kept for one name; a longer name is cut at a hyphen so an id stays readable. */
export const MAX_SLUG = 48;

const isSpace = (ch: string | undefined): boolean => ch === ' ' || ch === '\t';

/** Collapses every whitespace run to one space and trims. */
export function norm(s: string): string {
  let out = '';
  let gap = false;
  for (const ch of s) {
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '\f' || ch === '\v' || ch === ' ') gap = out !== '';
    else {
      if (gap) out += ' ';
      gap = false;
      out += ch;
    }
  }
  return out;
}

/** Removes the bold markers (`**`), which the spec formats put around keywords and ids. */
export function plain(s: string): string {
  return s.split('**').join('');
}

/** Number of leading spaces (a tab counts as 4). */
function indentOf(line: string): number {
  let n = 0;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === ' ') n++;
    else if (line[i] === '\t') n += 4;
    else break;
  }
  return n;
}

/** An ATX heading (up to 3 spaces, 1-6 hashes, a space), with an optional closing run of hashes dropped. */
function parseHeading(line: string): { level: number; text: string } | undefined {
  let i = 0;
  while (i < 3 && line[i] === ' ') i++;
  const start = i;
  while (line[i] === '#') i++;
  const level = i - start;
  if (level < 1 || level > 6 || !isSpace(line[i])) return undefined;
  let text = line.slice(i).trim();
  let end = text.length;
  while (end > 0 && text[end - 1] === '#') end--;
  if (end < text.length && (end === 0 || isSpace(text[end - 1]))) text = text.slice(0, end).trimEnd();
  return { level, text };
}

/** A list item: `-`, `*` or `+`, or up to 9 digits then `.` or `)`, followed by a space; the text after the marker. */
function parseItem(line: string): { ordered: boolean; text: string } | undefined {
  let i = 0;
  while (isSpace(line[i])) i++;
  const c = line[i];
  if ((c === '-' || c === '*' || c === '+') && isSpace(line[i + 1])) return { ordered: false, text: line.slice(i + 2).trim() };
  let d = 0;
  while (line[i + d] !== undefined && line[i + d]! >= '0' && line[i + d]! <= '9') d++;
  if (d >= 1 && d <= 9 && (line[i + d] === '.' || line[i + d] === ')') && isSpace(line[i + d + 1])) return { ordered: true, text: line.slice(i + d + 2).trim() };
  return undefined;
}

/**
 * One line with its HTML comments taken out. `inComment` says whether a comment from an earlier line is still open.
 * A comment is not content: a commented-out "MUST" line is not a requirement. Linear: each character is looked at once.
 */
export function withoutComments(raw: string, inComment: boolean): { text: string; inComment: boolean } {
  let text = '';
  let i = 0;
  let open = inComment;
  while (i < raw.length) {
    if (open) {
      const end = raw.indexOf('-->', i);
      if (end < 0) return { text, inComment: true };
      i = end + 3;
      open = false;
    } else {
      const start = raw.indexOf('<!--', i);
      if (start < 0) {
        text += raw.slice(i);
        break;
      }
      text += raw.slice(i, start);
      i = start + 4;
      open = true;
    }
  }
  return { text, inComment: open };
}

/**
 * The structure of a markdown text outside code fences: headings, list items and plain lines, in order. An item
 * absorbs the indented lines that directly follow it (a wrapped sentence); every plain line is its own block, so
 * requirements written one per line stay separate. Blank lines end an item.
 */
export function blocks(text: string): Block[] {
  const lines = text.split(/\r?\n/);
  const fenced = fenceMask(lines);
  const out: Block[] = [];
  let open: (Block & { kind: 'item' }) | undefined;
  let inComment = false;
  for (let i = 0; i < lines.length; i++) {
    if (fenced[i]) {
      open = undefined;
      continue;
    }
    const stripped = withoutComments(lines[i]!, inComment);
    inComment = stripped.inComment;
    const line = stripped.text;
    if (line.trim() === '') {
      open = undefined;
      continue;
    }
    const h = parseHeading(line);
    if (h) {
      out.push({ kind: 'heading', level: h.level, text: plain(h.text), line: i + 1 });
      open = undefined;
      continue;
    }
    const it = parseItem(line);
    if (it) {
      open = { kind: 'item', ordered: it.ordered, indent: indentOf(line), text: it.text, line: i + 1 };
      out.push(open);
      continue;
    }
    if (open && indentOf(line) >= 2) {
      open.text += ' ' + line.trim();
      continue;
    }
    open = undefined;
    out.push({ kind: 'para', text: line.trim(), line: i + 1 });
  }
  for (const b of out) if (b.kind !== 'heading') b.text = norm(plain(b.text));
  return out;
}

/** True when `s` has `word` (upper case, compared ignoring case) as a whole word: not inside a longer run of letters or digits. */
export function hasWord(s: string, word: string): boolean {
  return indexOfWord(s, word) >= 0;
}

const isAlnum = (ch: string | undefined): boolean => ch !== undefined && ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || (ch >= '0' && ch <= '9'));

/** Index of the first whole-word match of `word` (case-insensitive) at or after `from`, or -1. Linear: the scan never goes back. */
export function indexOfWord(s: string, word: string, from = 0): number {
  const hay = s.toUpperCase();
  const w = word.toUpperCase();
  let at = hay.indexOf(w, from);
  while (at >= 0) {
    if (!isAlnum(hay[at - 1]) && !isAlnum(hay[at + w.length])) return at;
    at = hay.indexOf(w, at + 1);
  }
  return -1;
}

/** True when `s` starts with `word` (case-insensitive) as a whole word. */
export function startsWithWord(s: string, word: string): boolean {
  return s.length >= word.length && s.slice(0, word.length).toUpperCase() === word.toUpperCase() && !isAlnum(s[word.length]);
}

/** A name as a slug: lower-case letters, digits and hyphens, cut at MAX_SLUG characters (at a hyphen when possible). '' when nothing is left. */
export function slug(raw: string): string {
  let out = '';
  let lastHyphen = true;
  for (const ch of raw.toLowerCase()) {
    const ok = (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9');
    if (ok) {
      out += ch;
      lastHyphen = false;
    } else if (!lastHyphen) {
      out += '-';
      lastHyphen = true;
    }
    if (out.length > MAX_SLUG + 16) break; // enough to find a cut point; the rest of a long name is not needed
  }
  if (out.length > MAX_SLUG) {
    const cut = out.lastIndexOf('-', MAX_SLUG);
    out = out.slice(0, cut > MAX_SLUG / 2 ? cut : MAX_SLUG);
  }
  while (out.endsWith('-')) out = out.slice(0, -1);
  return out;
}

/** Gives `id` a letter, which the proof parser requires: an id with only digits and hyphens gets `<prefix>-` in front. */
export function withLetter(id: string, prefix: string): string {
  for (const ch of id) if (ch >= 'a' && ch <= 'z') return id;
  return `${prefix}-${id}`;
}

/** A stable id from a written id such as `LOGIN-2` or `3.1`: lower case, with a letter. Undefined when nothing usable is left. */
export function idFrom(raw: string, prefix: string): string | undefined {
  const s = slug(raw);
  return s === '' ? undefined : withLetter(s, prefix);
}
