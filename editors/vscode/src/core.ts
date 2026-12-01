// Pure logic of the okproof VS Code extension. No vscode import and no I/O, so
// the repository's root tests can run it under plain Node. Every scan is linear
// (indexOf and character loops); no RegExp is built from input.
import { createHash } from 'node:crypto';

export interface CriterionLoc {
  /** "142.1" or "142.login". */
  id: string;
  issue: string;
  /** 0-based line of the "- [ ]" item in the proof file. */
  line: number;
  text: string;
}

export interface TagHit {
  id: string;
  /** Optional 4-hex text hash: [okproof:142.3#a1b2]. */
  hash?: string;
  line: number;
  start: number;
  end: number;
}

export interface Problem {
  line: number;
  start: number;
  end: number;
  severity: 'error' | 'warning';
  message: string;
  code: 'malformed-tag' | 'unknown-id' | 'text-changed';
}

const PREFIX = '[okproof:';

const isWord = (c: string): boolean => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c === '_' || c === '-';
const isSlug = (c: string): boolean => (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c === '-';
const isHex = (c: string): boolean => (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f');

/** First 4 hex of sha256 of the criterion text, whitespace collapsed and lower-cased. */
export function criterionHash(text: string): string {
  const norm = text.split(/\s+/).filter((t) => t !== '').join(' ').toLowerCase();
  return createHash('sha256').update(norm).digest('hex').slice(0, 4);
}

interface RawTag {
  line: number;
  start: number;
  end: number;
  tag?: { id: string; hash?: string };
}

function scanLine(text: string, line: number, out: RawTag[]): void {
  let from = 0;
  // Nearest "]" at or after the current tag; reused so a line of unclosed tags stays linear.
  let close = -2;
  for (;;) {
    const at = text.indexOf(PREFIX, from);
    if (at < 0) return;
    let i = at + PREFIX.length;
    const idStart = i;
    while (i < text.length && isWord(text[i]!)) i++;
    let ok = i > idStart && text[i] === '.';
    let hash: string | undefined;
    if (ok) {
      i++;
      const slugStart = i;
      while (i < text.length && isSlug(text[i]!)) i++;
      ok = i > slugStart;
    }
    const idEnd = i;
    if (ok && text[i] === '#') {
      const hs = i + 1;
      let j = hs;
      while (j < text.length && isHex(text[j]!)) j++;
      if (j - hs === 4) {
        hash = text.slice(hs, j);
        i = j;
      } else ok = false;
    }
    if (ok && text[i] !== ']') ok = false;
    if (ok) {
      out.push({ line, start: at, end: i + 1, tag: { id: text.slice(idStart, idEnd), ...(hash ? { hash } : {}) } });
      from = i + 1;
    } else {
      if (close !== -1 && close < at) close = text.indexOf(']', at);
      const end = close < 0 ? text.length : close + 1;
      out.push({ line, start: at, end });
      from = Math.max(end, at + PREFIX.length);
    }
  }
}

function scan(source: string): RawTag[] {
  const out: RawTag[] = [];
  const lines = source.split(/\r?\n/);
  for (let n = 0; n < lines.length; n++) if (lines[n]!.includes(PREFIX)) scanLine(lines[n]!, n, out);
  return out;
}

/** Well-formed tags, in file order. */
export function findTags(source: string): TagHit[] {
  return scan(source).flatMap((r) => (r.tag ? [{ ...r.tag, line: r.line, start: r.start, end: r.end }] : []));
}

/** The tag under a cursor position, if any. */
export function tagAt(source: string, line: number, character: number): TagHit | undefined {
  return findTags(source).find((t) => t.line === line && character >= t.start && character <= t.end);
}

/** Criteria of one proof file, tolerant: a line that cannot be parsed is skipped, never thrown on. */
export function parseCriteria(source: string): CriterionLoc[] {
  const out: CriterionLoc[] = [];
  let issue = '';
  let index = 0;
  const lines = source.split(/\r?\n/);
  for (let n = 0; n < lines.length; n++) {
    const t = lines[n]!.trimStart();
    if (!issue && t.startsWith('##')) {
      let s = t.slice(2).trimStart();
      if (s.startsWith('#')) s = s.slice(1);
      let e = 0;
      while (e < s.length && isWord(s[e]!)) e++;
      if (e > 0) issue = s.slice(0, e);
      continue;
    }
    if (!issue || !(t.startsWith('- [') || t.startsWith('* ['))) continue;
    const mark = t[3];
    if (t[4] !== ']' || (mark !== ' ' && mark !== 'x' && mark !== 'X') || t[5] !== ' ') continue;
    let body = t.slice(6).trim();
    if (body === '') continue;
    index++;
    let stable: string | undefined;
    if (body.startsWith('{')) {
      const close = body.indexOf('}');
      if (close > 0) {
        const tokens = body.slice(1, close).split(/\s+/).filter((x) => x !== '');
        const id = tokens.find((x) => x.startsWith('#'));
        const known = id !== undefined || tokens.includes('pre') || tokens.some((x) => x.length === 2 && (x[0] === 'E' || x[0] === 'e'));
        if (known) {
          if (id && id.length > 1) stable = id.slice(1);
          body = body.slice(close + 1).trim();
        }
      }
    }
    out.push({ id: `${issue}.${stable ?? index}`, issue, line: n, text: body });
  }
  return out;
}

/** id -> criterion, across all proof files (the first definition wins). */
export function indexCriteria(proofs: { file: string; source: string }[]): Map<string, CriterionLoc & { file: string }> {
  const map = new Map<string, CriterionLoc & { file: string }>();
  for (const p of proofs) for (const c of parseCriteria(p.source)) if (!map.has(c.id)) map.set(c.id, { ...c, file: p.file });
  return map;
}

/** Problems with the okproof tags of one source file. */
export function diagnose(source: string, index: Map<string, CriterionLoc>): Problem[] {
  const out: Problem[] = [];
  for (const r of scan(source)) {
    if (!r.tag) {
      out.push({ line: r.line, start: r.start, end: r.end, severity: 'error', code: 'malformed-tag', message: 'Malformed okproof tag. Write [okproof:<issue>.<n>], for example [okproof:142.1].' });
      continue;
    }
    const c = index.get(r.tag.id);
    if (!c) {
      out.push({ line: r.line, start: r.start, end: r.end, severity: 'error', code: 'unknown-id', message: `No criterion ${r.tag.id} in .okproof/. The tag claims nothing.` });
    } else if (r.tag.hash && r.tag.hash !== criterionHash(c.text)) {
      out.push({ line: r.line, start: r.start, end: r.end, severity: 'warning', code: 'text-changed', message: `Criterion text changed since this test was tagged (now #${criterionHash(c.text)}). Re-read ${r.tag.id}, then update the hash.` });
    }
  }
  return out;
}

export interface LedgerLike {
  entries?: { id: string; verdict?: string; tests?: { title: string; status: string }[] }[];
}

export interface Claims {
  tests: number;
  passed: number;
  verdict: string;
}

/** The verdict words the okproof ledger can hold. Anything else is shown as "unknown". */
const VERDICTS: ReadonlySet<string> = new Set(['met', 'failed', 'unproven', 'untested', 'insufficient', 'flaky', 'partial', 'wrong-build']);

/** A ledger verdict that is safe to place in a CodeLens title. */
export function safeVerdict(v: unknown): string {
  return typeof v === 'string' && VERDICTS.has(v) ? v : 'unknown';
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Criterion id -> how many tests claim it, from `.okproof/ledger-*.json` contents. The input comes from a
 * file in the workspace (possibly a cloned repo), so every shape is checked and invalid pieces are skipped.
 */
export function claimCounts(ledgers: unknown[]): Map<string, Claims> {
  const map = new Map<string, Claims>();
  if (!Array.isArray(ledgers)) return map;
  for (const l of ledgers) {
    if (!isObj(l) || !Array.isArray(l.entries)) continue;
    for (const e of l.entries as unknown[]) {
      if (!isObj(e) || typeof e.id !== 'string') continue;
      const tests = (Array.isArray(e.tests) ? (e.tests as unknown[]) : []).filter((t): t is Record<string, unknown> => isObj(t) && typeof t.title === 'string' && typeof t.status === 'string');
      map.set(e.id, { tests: tests.length, passed: tests.filter((t) => t.status === 'passed').length, verdict: e.verdict === undefined ? 'untested' : safeVerdict(e.verdict) });
    }
  }
  return map;
}

/** The CodeLens text for a criterion line. */
export function lensTitle(c: Claims | undefined): string {
  if (!c || c.tests === 0) return 'okproof: no test claims this';
  return `okproof: ${c.tests} test${c.tests === 1 ? '' : 's'} claim${c.tests === 1 ? 's' : ''} this (${c.passed} passed) - ${safeVerdict(c.verdict)}`;
}
