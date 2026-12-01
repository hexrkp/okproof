import { scrubEnv } from './scrub-env.js';
import type { Action } from './verify/actions.js';
export type Severity = 'low' | 'medium' | 'high' | 'critical';
export declare const SEVERITIES: readonly Severity[];
export type FindingVerdict = 'confirmed' | 'fixed' | 'false-positive-suspect' | 'outside-scope' | 'unverified';
export interface ReproCommand {
    command: string;
}
export interface ReproActions {
    actions: Action[];
    baseUrl?: string;
}
export interface ReviewFinding {
    id: string;
    title: string;
    claim: string;
    file?: string;
    line?: number;
    quote?: string;
    severity?: Severity;
    /** The revision the review was written against (a commit-ish). Default: the history of the file. */
    rev?: string;
    repro?: ReproCommand | ReproActions;
    /** Set when a field could not be used (for example a NUL byte). The finding is then reported unverified with this reason. */
    problem?: string;
}
export interface FindingResult {
    id: string;
    title: string;
    severity: Severity;
    verdict: FindingVerdict;
    /** One plain sentence saying why. */
    reason: string;
    file?: string;
    line?: number;
}
export interface VerifyFindingsOptions {
    /** Repository root. Default: the working directory. */
    cwd?: string;
    /** Pull request base ref: findings about files outside `git diff base...HEAD` are outside-scope. */
    base?: string;
    /** Allow `repro.command` to run. Default false. */
    allowCommands?: boolean;
    /** App URL for action-list repros that carry no baseUrl. */
    url?: string;
    /** Lines of slack around `line` when matching the quote. Default 5. */
    fuzz?: number;
    /** Severity at or above which a confirmed finding blocks. Default high. */
    blockingSeverity?: Severity;
    /** Test hooks. */
    runCommand?: (command: string, cwd: string, timeoutMs?: number) => {
        status: number | null;
        output: string;
    };
    /** Total wall-clock budget for all repro commands in one run, in ms. Default 30 minutes. */
    commandBudgetMs?: number;
    /** Test hook: the clock used for the budget. */
    now?: () => number;
    replayActions?: (actions: Action[], baseUrl: string) => Promise<{
        assertions: number;
        failed: number;
    }>;
}
export declare const DEFAULT_BLOCKING: Severity;
export declare const DEFAULT_COMMAND_BUDGET_MS: number;
export declare const isSeverityName: (v: string) => v is Severity;
/** A revision goes into git: refuse empty, option-looking, or NUL/CR/LF-carrying names. */
export declare function isSafeRev(rev: string): boolean;
/** The `- key: value` markdown form (docs/review-findings.md). One finding per "## id: title" heading. */
export declare function parseFindingsMarkdown(text: string): unknown[];
/** Reads findings from JSON (an array, or {findings: [...]}) or from the markdown form. Throws a plain message on a bad file. */
export declare function parseFindings(text: string, file?: string): ReviewFinding[];
/** Where the quote's lines start in `content` (1-based), preferring a start near `line`. Linear in the file size per candidate. */
export declare function findQuote(content: string, quote: string, line?: number, fuzz?: number): {
    at?: number;
    nearLine: boolean;
};
export { scrubEnv };
/** A base ref goes into `git diff <base>...HEAD`: refuse anything git could read as an option (for example --output=<file>). */
export declare function assertSafeBase(base: string): void;
export declare function verifyFindings(findings: ReviewFinding[], o?: VerifyFindingsOptions): Promise<FindingResult[]>;
export declare const isBlocking: (r: FindingResult, threshold?: Severity) => boolean;
export declare function renderFindingsJson(results: FindingResult[], threshold?: Severity): string;
/** Makes untrusted text safe inside a markdown table cell or line: no HTML, links, images, mentions, code spans or control characters. */
export declare function mdSafe(s: string): string;
export declare function renderFindingsMarkdown(results: FindingResult[], threshold?: Severity): string;
