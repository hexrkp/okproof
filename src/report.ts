// okproof report: one static HTML file from one or more ledger JSON files.
//
// No script, no external asset, no network: inline CSS only, and a CSP meta tag that allows
// nothing else. Criterion text and test titles come from issues and test files, so every
// interpolated value goes through esc(). With several ledgers (for example the artifacts of
// earlier runs, given oldest first) the report shows a history per issue; with one it shows
// that run.
import { lstat, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { MAX_RESULTS_BYTES } from './junit.js';
import type { Ledger, LedgerEntry } from './ledger.js';

export interface ReportRun {
  /** What to call this run in the history: a file name, a date or a run number. */
  label: string;
  ledger: Ledger;
}

const VERDICTS = ['met', 'failed', 'unproven', 'untested', 'insufficient', 'flaky', 'partial', 'wrong-build'] as const;

export function esc(value: unknown): string {
  return String(value ?? '')
    .split('&').join('&amp;')
    .split('<').join('&lt;')
    .split('>').join('&gt;')
    .split('"').join('&quot;')
    .split("'").join('&#39;');
}

interface Counts {
  total: number;
  flaky: number;
  verdicts: Record<(typeof VERDICTS)[number], number>;
}

export function countEntries(entries: LedgerEntry[]): Counts {
  const verdicts = { met: 0, failed: 0, unproven: 0, untested: 0, insufficient: 0, flaky: 0, partial: 0, 'wrong-build': 0 };
  let flaky = 0;
  for (const e of entries) {
    if (e.verdict in verdicts) verdicts[e.verdict] += 1;
    for (const t of e.tests ?? []) if (t.status === 'flaky') flaky += 1;
  }
  return { total: entries.length, flaky, verdicts };
}

export const CSS = `
:root{color-scheme:light dark;--bg:#fff;--fg:#1c1f23;--mute:#5b636d;--line:#d6dae0;--ok:#116329;--bad:#b3261e;--warn:#8a5a00}
@media (prefers-color-scheme:dark){:root{--bg:#14171a;--fg:#e6e8eb;--mute:#9aa3ad;--line:#2d333b;--ok:#56d364;--bad:#ff7b72;--warn:#e3b341}}
body{margin:0 auto;max-width:64rem;padding:1.5rem 1rem;background:var(--bg);color:var(--fg);font:15px/1.5 system-ui,sans-serif}
h1{font-size:1.4rem}h2{font-size:1.15rem;margin-top:2rem}table{border-collapse:collapse;width:100%;margin:.5rem 0}
th,td{border-bottom:1px solid var(--line);padding:.35rem .5rem;text-align:left;vertical-align:top}th{color:var(--mute);font-weight:600}
.met{color:var(--ok)}.failed,.insufficient{color:var(--bad)}.unproven,.untested,.flaky{color:var(--warn)}.mute{color:var(--mute)}
.wrap{overflow-x:auto}code{font-family:ui-monospace,monospace;font-size:.9em}
`;

function historyTable(rows: Array<{ label: string; ledger: Ledger }>): string {
  const body = rows
    .map(({ label, ledger }) => {
      const c = countEntries(ledger.entries);
      return `<tr><td>${esc(label)}</td><td>${c.verdicts.met} / ${c.total}</td><td class="failed">${c.verdicts.failed}</td><td class="unproven">${c.verdicts.unproven}</td><td class="untested">${c.verdicts.untested}</td><td class="insufficient">${c.verdicts.insufficient}</td><td class="flaky">${c.flaky}</td><td>${ledger.proven ? '<span class="met">proven</span>' : '<span class="failed">not proven</span>'}</td></tr>`;
    })
    .join('');
  return `<div class="wrap"><table><thead><tr><th>Run</th><th>Met</th><th>Failed</th><th>Unproven</th><th>Untested</th><th>Insufficient</th><th>Flaky tests</th><th>Result</th></tr></thead><tbody>${body}</tbody></table></div>`;
}

function criteriaTable(ledger: Ledger): string {
  const body = ledger.entries
    .map((e) => {
      const level = e.level === undefined ? '' : `E${e.level}${e.required !== undefined ? ` (needs E${e.required})` : ''}`;
      const tests = (e.tests ?? []).map((t) => `${esc(t.title)} <span class="mute">[${esc(t.status)}]</span>`).join('<br>') || '<span class="mute">no test claims it</span>';
      return `<tr><td><code>${esc(e.id)}</code></td><td>${esc(e.text)}</td><td class="${esc(e.verdict)}">${esc(e.verdict)}</td><td>${esc(level)}</td><td>${tests}</td></tr>`;
    })
    .join('');
  return `<div class="wrap"><table><thead><tr><th>Criterion</th><th>Text</th><th>Verdict</th><th>Level</th><th>Tests</th></tr></thead><tbody>${body}</tbody></table></div>`;
}

/** The report as one HTML document. Runs are in the order given (oldest first). */
export function buildReportHtml(runs: ReportRun[]): string {
  const issues = new Map<string, ReportRun[]>();
  for (const r of runs) {
    const list = issues.get(r.ledger.issue) ?? [];
    list.push(r);
    issues.set(r.ledger.issue, list);
  }
  const sections = [...issues.entries()].map(([issue, list]) => {
    const latest = list[list.length - 1]!;
    const history = list.length > 1 ? `<h3>History (${list.length} runs, oldest first)</h3>${historyTable(list)}` : '';
    return `<section><h2>#${esc(issue)} ${esc(latest.ledger.title)}</h2>${historyTable([latest])}${history}<h3>Criteria in ${esc(latest.label)}</h3>${criteriaTable(latest.ledger)}</section>`;
  });
  const all = runs.flatMap((r) => r.ledger.entries);
  const total = countEntries(all);
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">
<title>okproof report</title><style>${CSS}</style></head><body>
<h1>okproof report</h1>
<p class="mute">${runs.length} ledger${runs.length === 1 ? '' : 's'}, ${issues.size} issue${issues.size === 1 ? '' : 's'}. Static file: no scripts, no external assets. Verdicts are those in the ledger files; this report does not re-judge them. ${total.flaky} flaky test result${total.flaky === 1 ? '' : 's'} across all runs.</p>
${sections.join('\n')}
</body></html>
`;
}

function isLedger(v: unknown): v is Ledger {
  const l = v as Ledger | null;
  return l !== null && typeof l === 'object' && typeof l.issue === 'string' && Array.isArray(l.entries) && l.entries.every((e) => e && typeof e.id === 'string' && typeof e.verdict === 'string');
}

/** Reads ledger JSON files; a directory contributes its ledger-*.json files, by name. */
export async function readRuns(inputs: string[]): Promise<ReportRun[]> {
  const files: string[] = [];
  for (const p of inputs) {
    if (p.endsWith('.json')) files.push(p);
    else files.push(...(await readdir(p)).filter((n) => n.startsWith('ledger-') && n.endsWith('.json')).sort().map((n) => join(p, n)));
  }
  const runs: ReportRun[] = [];
  for (const f of files) {
    let doc: unknown;
    const size = (await stat(f)).size;
    if (size > MAX_RESULTS_BYTES) throw new Error(`${f} is larger than ${MAX_RESULTS_BYTES} bytes; refusing to read it.`);
    try {
      doc = JSON.parse(await readFile(f, 'utf8'));
    } catch (e) {
      throw new Error(`${f} is not valid JSON: ${(e as Error).message}`);
    }
    if (!isLedger(doc)) throw new Error(`${f} is not an okproof ledger (needs issue and entries).`);
    runs.push({ label: f.split('\\').join('/').split('/').slice(-2).join('/'), ledger: doc });
  }
  return runs;
}

/** okproof report [--out file] <ledger.json|dir>... */
export async function runReportCommand(argv: string[]): Promise<number> {
  let out = 'okproof-report.html';
  const inputs: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--out') out = argv[++i] ?? '';
    else if (a.startsWith('--out=')) out = a.slice('--out='.length);
    else if (a.startsWith('--')) {
      console.error(`Unknown option ${a}. Usage: okproof report [--out file.html] <ledger.json|dir>...`);
      return 2;
    } else inputs.push(a);
  }
  if (out === '' || inputs.length === 0) {
    console.error('Usage: okproof report [--out file.html] <ledger.json|dir>... (a directory contributes its ledger-*.json files)');
    return 2;
  }
  const runs = await readRuns(inputs);
  if (runs.length === 0) {
    console.error('No ledger files found.');
    return 2;
  }
  try {
    if ((await lstat(out)).isSymbolicLink()) {
      console.error(`Refusing to write ${out}: it is a symbolic link.`);
      return 2;
    }
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
  }
  await writeFile(out, buildReportHtml(runs));
  console.log(`Wrote ${out} (${runs.length} ledger${runs.length === 1 ? '' : 's'}).`);
  return 0;
}
