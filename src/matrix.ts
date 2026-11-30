// `okproof matrix`: one repository-wide view of criteria. Across every proof folder and every
// issue, which criteria have no linked passing test right now? It reads proof files and test
// results only and runs nothing. Ledgers are built exactly as the gate and `review` build them
// (ledgersFromResults); this file only arranges them: unmet criteria first, then the met ones.
import { access, writeFile } from 'node:fs/promises';
import { formatLevel, type EvidenceLevel } from './evidence.js';
import type { Ledger, LedgerEntry } from './ledger.js';
import { loadResults, splitResultsSpec } from './results-merge.js';
import { CSS, esc } from './report.js';
import type { TagScope } from './tag-scope.js';
import { ledgersFromResults } from './trust.js';

export const MATRIX_JSON_VERSION = 1;

/** Unmet verdicts, most urgent first. Anything else is met. */
export const UNMET_ORDER = ['failed', 'flaky', 'unproven', 'untested', 'insufficient', 'partial', 'wrong-build'] as const;

export interface MatrixTest {
  title: string;
  status: string;
  file?: string;
}

export interface MatrixCriterion {
  id: string;
  text: string;
  verdict: string;
  met: boolean;
  level?: number;
  required?: number;
  tests: MatrixTest[];
  reason?: string;
}

export interface MatrixIssue {
  dir: string;
  issue: string;
  title: string;
  /** Unmet criteria first (in UNMET_ORDER), then the met ones; the proof file's order inside each group. */
  criteria: MatrixCriterion[];
}

export interface Matrix {
  schemaVersion: 1;
  ok: boolean;
  summary: { criteria: number; met: number; unmet: number; byVerdict: Record<string, number> };
  issues: MatrixIssue[];
  warnings: string[];
  notes: string[];
}

export interface MatrixOptions {
  dirs: string[];
  results: string[];
  format?: string;
  minLevel?: EvidenceLevel;
  proofMatchesBase?: boolean;
  tagScope?: TagScope;
  allowQuarantined?: boolean;
  strictAssertions?: boolean;
}

const norm = (p: string): string => p.split('\\').join('/');
const rank = (verdict: string): number => {
  const i = (UNMET_ORDER as readonly string[]).indexOf(verdict);
  return i === -1 ? UNMET_ORDER.length : i;
};

function criterionFor(e: LedgerEntry): MatrixCriterion {
  return {
    id: e.id,
    text: e.text,
    verdict: e.verdict,
    met: e.verdict === 'met',
    ...(e.level !== undefined ? { level: e.level } : {}),
    ...(e.required !== undefined ? { required: e.required } : {}),
    tests: (e.tests ?? []).map((t) => ({ title: t.title, status: t.status, ...(t.file ? { file: norm(t.file) } : {}) })),
    ...(e.reason ? { reason: e.reason } : {}),
  };
}

/** Arranges ledgers: stable sort, so unmet verdicts lead (by UNMET_ORDER) and met criteria follow in proof-file order. */
export function matrixFromLedgers(entries: { dir: string; ledger: Ledger }[], warnings: string[] = [], notes: string[] = []): Matrix {
  const issues: MatrixIssue[] = entries.map(({ dir, ledger }) => ({
    dir,
    issue: ledger.issue,
    title: ledger.title,
    criteria: ledger.entries.map(criterionFor).sort((a, b) => (a.met ? 1 : 0) - (b.met ? 1 : 0) || rank(a.verdict) - rank(b.verdict)),
  }));
  const byVerdict: Record<string, number> = {};
  let criteria = 0;
  let met = 0;
  for (const i of issues) {
    for (const c of i.criteria) {
      criteria += 1;
      if (c.met) met += 1;
      else byVerdict[c.verdict] = (byVerdict[c.verdict] ?? 0) + 1;
    }
  }
  return { schemaVersion: MATRIX_JSON_VERSION, ok: criteria === met, summary: { criteria, met, unmet: criteria - met, byVerdict }, issues, warnings, notes };
}

export async function buildMatrix(opts: MatrixOptions): Promise<Matrix> {
  for (const d of opts.dirs) {
    try {
      await access(d);
    } catch {
      throw new Error(`Proof folder ${d} does not exist.`);
    }
  }
  const loaded = await loadResults(splitResultsSpec(opts.results), { format: opts.format });
  const found: { dir: string; ledger: Ledger }[] = [];
  const notes: string[] = [];
  for (const dir of opts.dirs) {
    const ledgers = await ledgersFromResults(dir, opts.results, { format: opts.format, lint: {}, loaded, minLevel: opts.minLevel, proofMatchesBase: opts.proofMatchesBase, tagScope: opts.tagScope, allowQuarantined: opts.allowQuarantined, strictAssertions: opts.strictAssertions });
    if (ledgers.length === 0) notes.push(`${dir}: no proof files found.`);
    for (const ledger of ledgers) found.push({ dir, ledger });
  }
  return matrixFromLedgers(found, [...loaded.warnings], notes);
}

/**
 * One line of plain text for a terminal or a log: line breaks and tabs become spaces, and every other control character
 * (including the escape that starts a terminal sequence) becomes a question mark, because criterion text and test titles
 * come from the pull request. Linear in the length.
 */
export const oneLine = (s: string): string => {
  let out = '';
  for (const ch of s) {
    const code = ch.codePointAt(0) ?? 0;
    if (code === 9 || code === 10 || code === 13) out += ' ';
    else if (code < 32 || (code >= 127 && code <= 159)) out += '?';
    else out += ch;
  }
  return out;
};
const levelText = (c: MatrixCriterion): string => (c.level !== undefined && c.required !== undefined ? formatLevel(c.level as EvidenceLevel, c.required as EvidenceLevel) : c.level !== undefined ? `E${c.level}` : '-');

export function summaryLine(m: Matrix): string {
  const s = m.summary;
  if (s.criteria === 0) return 'okproof matrix: 0 criteria found.';
  const known = (UNMET_ORDER as readonly string[]).filter((v) => s.byVerdict[v]);
  const other = Object.keys(s.byVerdict).filter((v) => !(UNMET_ORDER as readonly string[]).includes(v));
  const parts = [...known, ...other].map((v) => `${s.byVerdict[v]} ${v}`);
  return `okproof matrix: ${s.criteria} criteri${s.criteria === 1 ? 'on' : 'a'}, ${s.met} met, ${s.unmet} unmet${parts.length ? ` (${parts.join(', ')})` : ''}.`;
}

export function renderMatrixText(m: Matrix): string {
  const lines: string[] = [summaryLine(m)];
  for (const w of m.warnings) lines.push(oneLine(w));
  for (const n of m.notes) lines.push(oneLine(n));
  for (const i of m.issues) {
    const unmet = i.criteria.filter((c) => !c.met).length;
    lines.push('', `#${oneLine(i.issue)} ${oneLine(i.title)} [${oneLine(i.dir)}]: ${i.criteria.length - unmet}/${i.criteria.length} met`);
    for (const c of i.criteria) {
      lines.push(`  ${c.met ? 'ok  ' : 'FAIL'} ${oneLine(c.id)}  ${c.verdict}  ${levelText(c)}  ${oneLine(c.text)}`);
      if (c.reason) lines.push(`        ${oneLine(c.reason)}`);
      if (c.tests.length === 0) lines.push('        no test claims it');
      for (const t of c.tests) lines.push(`        ${oneLine(t.title)} (${oneLine(t.status)}${t.file ? `, ${oneLine(t.file)}` : ''})`);
    }
  }
  return lines.join('\n');
}

export function renderMatrixJson(m: Matrix): string {
  return JSON.stringify({ command: 'matrix', ...m });
}

/** A small self-contained page: inline CSS, no script, a CSP that allows nothing else. Every string goes through esc(). */
export function renderMatrixHtml(m: Matrix): string {
  const sections = m.issues.map((i) => {
    const rows = i.criteria
      .map((c) => {
        const tests = c.tests.map((t) => `${esc(t.title)} <span class="mute">[${esc(t.status)}${t.file ? `, ${esc(t.file)}` : ''}]</span>`).join('<br>') || '<span class="mute">no test claims it</span>';
        const why = c.reason ? `<br><span class="mute">${esc(c.reason)}</span>` : '';
        return `<tr><td><code>${esc(c.id)}</code></td><td>${esc(c.text)}${why}</td><td class="${c.met ? 'met' : esc(c.verdict)}">${esc(c.verdict)}</td><td>${esc(levelText(c))}</td><td>${tests}</td></tr>`;
      })
      .join('');
    return `<section><h2>#${esc(i.issue)} ${esc(i.title)} <span class="mute">${esc(i.dir)}</span></h2><div class="wrap"><table><thead><tr><th>Criterion</th><th>Text</th><th>Verdict</th><th>Level</th><th>Claiming tests</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
  });
  const extra = [...m.warnings, ...m.notes].map((n) => `<p class="mute">${esc(n)}</p>`).join('');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">
<title>okproof matrix</title><style>${CSS}</style></head><body>
<h1>okproof matrix</h1>
<p>${esc(summaryLine(m))}</p>
<p class="mute">Static file: no scripts, no external assets. Unmet criteria come first in each issue. Built from test results; nothing was run.</p>
${extra}
${sections.join('\n')}
</body></html>
`;
}

export async function writeMatrixHtml(file: string, m: Matrix): Promise<void> {
  await writeFile(file, renderMatrixHtml(m));
}
