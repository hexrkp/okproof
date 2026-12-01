import { type EvidenceLevel } from './evidence.js';
import type { Ledger } from './ledger.js';
import type { TagScope } from './tag-scope.js';
export declare const MATRIX_JSON_VERSION = 1;
/** Unmet verdicts, most urgent first. Anything else is met. */
export declare const UNMET_ORDER: readonly ['failed', 'flaky', 'unproven', 'untested', 'insufficient', 'partial', 'wrong-build'];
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
    summary: {
        criteria: number;
        met: number;
        unmet: number;
        byVerdict: Record<string, number>;
    };
    issues: MatrixIssue[];
    warnings: string[];
    notes: string[];
    /** Proof files that could not be read. Their criteria are missing from the matrix, so any of these makes it not ok. */
    problems: string[];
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
/** Arranges ledgers: stable sort, so unmet verdicts lead (by UNMET_ORDER) and met criteria follow in proof-file order. */
export declare function matrixFromLedgers(entries: {
    dir: string;
    ledger: Ledger;
}[], warnings?: string[], notes?: string[], problems?: string[]): Matrix;
export declare function buildMatrix(opts: MatrixOptions): Promise<Matrix>;
/**
 * One line of plain text for a terminal or a log: line breaks and tabs become spaces, and every other control character
 * (including the escape that starts a terminal sequence) becomes a question mark, because criterion text and test titles
 * come from the pull request. Linear in the length.
 */
export declare const oneLine: (s: string) => string;
export declare function summaryLine(m: Matrix): string;
export declare function renderMatrixText(m: Matrix): string;
export declare function renderMatrixJson(m: Matrix): string;
/** A small self-contained page: inline CSS, no script, a CSP that allows nothing else. Every string goes through esc(). */
export declare function renderMatrixHtml(m: Matrix): string;
export declare function writeMatrixHtml(file: string, m: Matrix): Promise<void>;
