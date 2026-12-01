import { type Ledger, type LedgerEntry } from './ledger.js';
export interface ReportRun {
    /** What to call this run in the history: a file name, a date or a run number. */
    label: string;
    ledger: Ledger;
}
declare const VERDICTS: readonly ['met', 'failed', 'unproven', 'untested', 'insufficient', 'flaky', 'partial', 'wrong-build'];
export declare function esc(value: unknown): string;
interface Counts {
    total: number;
    flaky: number;
    verdicts: Record<(typeof VERDICTS)[number], number>;
}
export declare function countEntries(entries: LedgerEntry[]): Counts;
export declare const CSS = "\n:root{color-scheme:light dark;--bg:#fff;--fg:#1c1f23;--mute:#5b636d;--line:#d6dae0;--ok:#116329;--bad:#b3261e;--warn:#8a5a00}\n@media (prefers-color-scheme:dark){:root{--bg:#14171a;--fg:#e6e8eb;--mute:#9aa3ad;--line:#2d333b;--ok:#56d364;--bad:#ff7b72;--warn:#e3b341}}\nbody{margin:0 auto;max-width:64rem;padding:1.5rem 1rem;background:var(--bg);color:var(--fg);font:15px/1.5 system-ui,sans-serif}\nh1{font-size:1.4rem}h2{font-size:1.15rem;margin-top:2rem}table{border-collapse:collapse;width:100%;margin:.5rem 0}\nth,td{border-bottom:1px solid var(--line);padding:.35rem .5rem;text-align:left;vertical-align:top}th{color:var(--mute);font-weight:600}\n.met{color:var(--ok)}.failed,.insufficient{color:var(--bad)}.unproven,.untested,.flaky{color:var(--warn)}.mute{color:var(--mute)}\n.wrap{overflow-x:auto}code{font-family:ui-monospace,monospace;font-size:.9em}\n";
/** The report as one HTML document. Runs are in the order given (oldest first). */
export declare function buildReportHtml(runs: ReportRun[]): string;
/** Reads ledger JSON files; a directory contributes its ledger-*.json files, by name. */
export declare function readRuns(inputs: string[]): Promise<ReportRun[]>;
/** okproof report [--out file] <ledger.json|dir>... */
export declare function runReportCommand(argv: string[]): Promise<number>;
export {};
