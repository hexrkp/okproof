import type { Page, Problems } from '../driver/index.js';
export type FindingKind = 'console-error' | 'page-exception' | 'http-error' | 'request-failed' | 'unnamed-control' | 'broken-link' | 'horizontal-overflow' | 'violation';
export interface Finding {
    kind: FindingKind;
    /** 1 (cosmetic) to 5 (broken). Severity 3 and above can refute a criterion. */
    severity: 1 | 2 | 3 | 4 | 5;
    title: string;
    detail: string;
    url: string;
    /** Index of the action after which this was seen. */
    step: number;
    /** Set by attribution.ts when the finding was lowered because the agent did not cause it. */
    downgraded?: 'third-party' | 'baseline';
}
/** A confirmed finding at or above this severity refutes the criterion. */
export declare const REFUTE_SEVERITY = 3;
export interface ProblemCursor {
    console: number;
    network: number;
}
/** Turns problems logged since `cursor` into findings. Pure. */
export declare function problemFindings(problems: Problems, cursor: ProblemCursor, ctx: {
    url: string;
    step: number;
    offline?: boolean;
}): Finding[];
/** Interactive elements with no accessible name. Pure. */
export declare function snapshotFindings(snapshotText: string, ctx: {
    url: string;
    step: number;
}): Finding[];
export declare function overflowFinding(m: {
    scrollWidth: number;
    innerWidth: number;
}, ctx: {
    url: string;
    step: number;
}): Finding | undefined;
export interface FetchResponseLike {
    status: number;
    headers?: {
        get(name: string): string | null;
    };
}
export type FetchLike = (url: string, init: {
    method: string;
    signal: AbortSignal;
    redirect?: 'manual' | 'follow';
}) => Promise<FetchResponseLike>;
export interface BrokenLinkOptions {
    cap?: number;
    fetch?: FetchLike;
    /** Read-only mode: HEAD only (never GET) and skip links whose path looks state-changing. Default: the read-only default. */
    readOnly?: boolean;
}
/** Checks up to `cap` same-origin links. Sends no cookies, so authenticated links may report 401/403. */
export declare function brokenLinkFindings(links: string[], origin: string, ctx: {
    url: string;
    step: number;
}, opts?: BrokenLinkOptions): Promise<Finding[]>;
export interface DetectorOptions {
    baseUrl: string;
    /** Opt in to link checking (extra HTTP requests). Default false. */
    checkLinks?: boolean;
    fetch?: FetchLike;
    /** Read-only link checks (HEAD only). Default: the read-only default. */
    readOnly?: boolean;
}
/** Stateful runner: remembers how much of the problem log it has seen and dedupes by kind+title. */
export declare class Detectors {
    private readonly page;
    private readonly opts;
    private cursor;
    private readonly seen;
    offline: boolean;
    constructor(page: Page, opts: DetectorOptions);
    /** Runs every detector and returns only findings not seen before. */
    run(step: number, snapshotText?: string): Promise<Finding[]>;
}
export declare const findingKey: (f: {
    kind: string;
    title: string;
}) => string;
