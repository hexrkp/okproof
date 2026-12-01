// okproof brief-check: keep the acceptance criteria honest against the product brief.
//
// A brief or spec says "users must never be charged twice" and "sessions expire
// after 30 minutes". The proof files say what will be proven. This compares the
// two, deterministically and without a model:
//
//   uncovered      a brief rule with no criterion that shares enough of its words
//   contradiction  a criterion that talks about the same thing as a brief rule but
//                  disagrees: opposite polarity ("never X" against "X"), or a different
//                  number for the same unit ("5 attempts" against "3 attempts")
//   ungrounded     a criterion that matches no sentence of the brief
//
// It is keyword-based and English-only. It does not understand synonyms, negation
// scope or arithmetic, so a contradiction is a pointer to read both lines, and an
// uncovered rule may only mean the criterion uses other words.
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { parseProof, readProofFileSafe } from './proof.js';
import { criterionKeywords, forms } from './relevance.js';

export interface BriefRule {
  text: string;
  /** Nearest heading above it. */
  section: string;
  line: number;
  /** "must", "never", "always", "shall", "cannot" or "may not". */
  modal: string;
  negated: boolean;
}

export interface BriefSentence {
  text: string;
  line: number;
}

export interface BriefCheckCriterion {
  id: string;
  text: string;
  issue: string;
}

export interface Contradiction {
  rule: BriefRule;
  criterion: BriefCheckCriterion;
  kind: 'polarity' | 'number';
  detail: string;
}

export interface BriefCheckResult {
  rules: number;
  criteria: number;
  uncovered: BriefRule[];
  contradictions: Contradiction[];
  ungrounded: BriefCheckCriterion[];
}

const MAX_BRIEF = 1024 * 1024;

// ------------------------------------------------------------------ brief parsing

const NEGATORS = new Set(['not', 'never', 'no', 'cannot', 'without', 'neither', 'nor', 'none', 'nothing']);

const words = (text: string): string[] => {
  const out: string[] = [];
  let cur = '';
  for (const ch of text.toLowerCase().replace(/[’]/g, "'")) {
    if ((ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9') || ch === "'") cur += ch;
    else if (cur) { out.push(cur); cur = ''; }
  }
  if (cur) out.push(cur);
  return out;
};

/** True when the text says no / not / never / n't. */
export function isNegated(text: string): boolean {
  return words(text).some((w) => NEGATORS.has(w) || w.endsWith("n't"));
}

function modalOf(sentence: string): { modal: string; negated: boolean } | undefined {
  const w = words(sentence);
  const has = (x: string): boolean => w.includes(x);
  const modal = has('never')
    ? 'never'
    : has('cannot') || has("can't")
      ? 'cannot'
      : has('must') || has("mustn't")
        ? 'must'
        : has('shall') || has("shan't")
          ? 'shall'
          : has('may') && w[w.indexOf('may') + 1] === 'not'
            ? 'may not'
            : has('always')
              ? 'always'
              : undefined;
  return modal ? { modal, negated: isNegated(sentence) } : undefined;
}

function sentences(line: string): string[] {
  const out: string[] = [];
  let start = 0;
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if ((c === '.' || c === '!' || c === '?' || c === ';') && (i + 1 === line.length || line[i + 1] === ' ') && !/\d/.test(line[i - 1] ?? '')) {
      out.push(line.slice(start, i + 1));
      start = i + 1;
    }
  }
  out.push(line.slice(start));
  return out.map((s) => s.trim()).filter((s) => s !== '');
}

const clean = (s: string): string => s.replace(/[*_`]/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').trim();

/** Rules ("must/never/always/shall" sentences) and every other sentence of a brief, with headings as context. */
export function parseBrief(markdown: string): { rules: BriefRule[]; sentences: BriefSentence[] } {
  if (markdown.length > MAX_BRIEF) throw new Error(`The brief is larger than ${MAX_BRIEF / 1024} KB; refusing to read it.`);
  const rules: BriefRule[] = [];
  const all: BriefSentence[] = [];
  let section = '';
  let fence = false;
  const lines = markdown.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]!;
    const t = raw.trim();
    if (t.startsWith('```') || t.startsWith('~~~')) { fence = !fence; continue; }
    if (fence || t === '') continue;
    if (t.startsWith('#')) { section = clean(t.replace(/^#+\s*/, '')); continue; }
    const body = clean(t.replace(/^(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/, '').replace(/^>\s*/, ''));
    for (const s of sentences(body)) {
      all.push({ text: s, line: i + 1 });
      const m = modalOf(s);
      if (m) rules.push({ text: s, section, line: i + 1, modal: m.modal, negated: m.negated });
    }
  }
  return { rules, sentences: all };
}

// ------------------------------------------------------------------ comparison

const ALWAYS_IGNORE = new Set(['never', 'always', 'cannot', 'must', 'shall', 'may', 'not', 'every', 'any', 'only', 'ever']);

function keysOf(text: string): string[] {
  return criterionKeywords(text).filter((w) => !ALWAYS_IGNORE.has(w));
}

/** How many of `a`'s keywords `b` also has, by stem. */
function shared(a: string[], bSet: Set<string>): number {
  return a.filter((k) => forms(k).some((f) => bSet.has(f))).length;
}

const stemSet = (keys: string[]): Set<string> => new Set(keys.flatMap(forms));

/** Enough overlap to say two sentences talk about the same thing. */
function sameTopic(aKeys: string[], bKeys: string[]): boolean {
  if (aKeys.length === 0 || bKeys.length === 0) return false;
  const s = shared(aKeys, stemSet(bKeys));
  const need = Math.min(2, aKeys.length, bKeys.length);
  return s >= need && s / aKeys.length >= 0.34;
}

interface Quantity {
  value: number;
  unit: string;
}

/** "5 attempts", "30 minutes", "10MB", "15%": a number and the word (or %) right after it. Linear scan. */
export function quantities(text: string): Quantity[] {
  const out: Quantity[] = [];
  const n = text.length;
  let i = 0;
  while (i < n) {
    const c = text.charCodeAt(i);
    if (c < 48 || c > 57) { i++; continue; }
    let j = i;
    while (j < n && ((text.charCodeAt(j) >= 48 && text.charCodeAt(j) <= 57) || ((text[j] === '.' || text[j] === ',') && j + 1 < n && text.charCodeAt(j + 1) >= 48 && text.charCodeAt(j + 1) <= 57))) j++;
    const value = Number(text.slice(i, j).replace(/,/g, ''));
    let k = j;
    while (k < n && text[k] === ' ') k++;
    let unit = '';
    if (text[k] === '%') unit = '%';
    else {
      let m = k;
      while (m < n && ((text[m]! >= 'a' && text[m]! <= 'z') || (text[m]! >= 'A' && text[m]! <= 'Z'))) m++;
      unit = text.slice(k, m).toLowerCase();
    }
    if (unit !== '' && Number.isFinite(value) && !(i > 0 && /[A-Za-z]/.test(text[i - 1]!))) out.push({ value, unit });
    i = Math.max(j, i + 1);
  }
  return out;
}

const unitForms = (u: string): Set<string> => new Set(forms(u));
const sameUnit = (a: string, b: string): boolean => a === b || [...unitForms(a)].some((f) => unitForms(b).has(f));

export function checkBrief(brief: { rules: BriefRule[]; sentences: BriefSentence[] }, criteria: BriefCheckCriterion[]): BriefCheckResult {
  const cKeys = criteria.map((c) => keysOf(c.text));
  const uncovered: BriefRule[] = [];
  const contradictions: Contradiction[] = [];

  for (const rule of brief.rules) {
    const rKeys = keysOf(rule.text);
    let covered = false;
    for (let i = 0; i < criteria.length; i++) {
      const c = criteria[i]!;
      const keys = cKeys[i]!;
      if (!sameTopic(rKeys, keys)) continue;
      covered = true;
      // Polarity: the rule's content words are (nearly) all in the criterion, but one side negates and the other does not.
      const overlap = shared(rKeys, stemSet(keys));
      if (rKeys.length > 0 && overlap >= Math.max(2, Math.ceil(rKeys.length * 0.6)) && isNegated(c.text) !== rule.negated) {
        contradictions.push({
          rule,
          criterion: c,
          kind: 'polarity',
          detail: rule.negated ? `the brief says this must not happen ("${rule.text}") but the criterion states it as something that does` : `the brief requires this ("${rule.text}") but the criterion says it does not or must not happen`,
        });
      }
      // Numbers: the same unit with a value the brief never mentions.
      const rq = quantities(rule.text);
      const cq = quantities(c.text);
      for (const q of cq) {
        const same = rq.filter((r) => sameUnit(r.unit, q.unit));
        if (same.length > 0 && !same.some((r) => r.value === q.value)) {
          contradictions.push({ rule, criterion: c, kind: 'number', detail: `the brief says ${same.map((r) => `${r.value} ${r.unit}`).join(' / ')} but the criterion says ${q.value} ${q.unit}` });
        }
      }
    }
    if (!covered) uncovered.push(rule);
  }

  const sKeys = brief.sentences.map((s) => keysOf(s.text));
  const ungrounded = criteria.filter((_, i) => {
    const keys = cKeys[i]!;
    return keys.length > 0 && !sKeys.some((s) => sameTopic(keys, s));
  });
  return { rules: brief.rules.length, criteria: criteria.length, uncovered, contradictions, ungrounded };
}

// ------------------------------------------------------------------ files and output

export async function readCriteria(dir: string): Promise<BriefCheckCriterion[]> {
  const out: BriefCheckCriterion[] = [];
  for (const name of (await readdir(dir)).filter((n) => n.endsWith('.md') && !n.startsWith('ledger-')).sort()) {
    const r = await readProofFileSafe(join(dir, name));
    // A proof file that is not read would silently drop its criteria, and the check could then pass with a contradiction
    // missed. Fail instead, naming the file.
    if ('skipped' in r) throw new Error(`${join(dir, name)} was not read: it ${r.skipped}. brief-check needs every proof file, so it stops here.`);
    const proof = parseProof(r.text);
    for (const c of proof.criteria) out.push({ id: c.id, text: c.text, issue: proof.issue });
  }
  return out;
}

export function renderBriefCheck(r: BriefCheckResult, strict: boolean): string[] {
  const lines: string[] = [`brief-check: ${r.rules} brief rule${r.rules === 1 ? '' : 's'} against ${r.criteria} criteri${r.criteria === 1 ? 'on' : 'a'}.`];
  for (const c of r.contradictions) lines.push(`CONTRADICTION (${c.kind}) criterion ${c.criterion.id} "${c.criterion.text}" vs brief line ${c.rule.line}: ${c.detail}.`);
  for (const u of r.uncovered) lines.push(`${strict ? 'UNCOVERED' : 'warning: uncovered'} brief rule (line ${u.line}${u.section ? `, ${u.section}` : ''}, ${u.modal}): ${u.text}`);
  for (const g of r.ungrounded) lines.push(`warning: criterion ${g.id} "${g.text}" matches nothing in the brief.`);
  if (r.contradictions.length === 0 && r.uncovered.length === 0 && r.ungrounded.length === 0) lines.push('Every brief rule has a criterion, and no criterion contradicts the brief.');
  lines.push('Keyword-based and English-only: read both lines before acting on a contradiction.');
  return lines;
}

/** Exit code: 1 on a contradiction (or, with strict, an uncovered rule), else 0. */
export const briefExit = (r: BriefCheckResult, strict: boolean): number => (r.contradictions.length > 0 || (strict && r.uncovered.length > 0) ? 1 : 0);
