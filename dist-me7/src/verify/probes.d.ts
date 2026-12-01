import { type Page, type WaitUntil } from '../driver/index.js';
import { type Action, type RefEntry } from './actions.js';
import type { Violation } from './agent.js';
import { type PreparedAuth } from './auth.js';
import { type Finding } from './detectors.js';
import { type InspectResult } from './probe-dom.js';
import type { ResultFinding } from './types.js';
export type ProbeId = 'persistence' | 'back-forward' | 'double-submit' | 'narrow-viewport' | 'keyboard' | 'offline' | 'hostile-input' | 'n-records' | 'two-actors' | 'in-app-navigation';
export interface Probe {
    id: ProbeId;
    title: string;
    /** What a confirmed finding from this probe is worth. 3 and above refutes a criterion. */
    severity: 3 | 4 | 5;
    /** Words or phrases in a criterion that make this probe relevant. */
    keywords: string[];
    /** One line for docs and logs: what it catches. */
    catches: string;
    /** Detector findings (after the first page load) worth keeping from this probe's run. */
    keep?: (f: Finding) => boolean;
    run(s: ProbeSession): Promise<void>;
}
export declare const SUCCESS_WORDS: string[];
/** A recording session over one live page. */
export declare class ProbeSession {
    readonly page: Page;
    readonly baseUrl: string;
    private readonly probe;
    readonly actions: Action[];
    readonly violations: Violation[];
    readonly findings: Finding[];
    /** Why the probe could not run on this app (no form, no link, ...). Empty when it ran. */
    note: string;
    private readonly detectors;
    private marks;
    constructor(page: Page, baseUrl: string, probe: Probe);
    /** A fresh text nobody else has typed, stable across the live run and its replay. */
    marker(): string;
    /** Runs and records one action. Returns false, recording nothing, when it could not run. */
    step(a: Action): Promise<boolean>;
    /** Runs an assertion and records it. If it fails, that is a violation (the bug is present). */
    claim(v: {
        title: string;
        expected: string;
        actual?: string;
    }, check: Action): Promise<boolean>;
    /** Opens the app's start page and looks around. */
    start(): Promise<InspectResult | undefined>;
    inspect(): Promise<InspectResult>;
    entries(): Promise<RefEntry[]>;
    currentPath(): Promise<string>;
}
export declare const target: (e: RefEntry) => {
    role: string;
    name: string;
    nth: number;
};
export declare const isTextbox: (e: RefEntry) => boolean;
/** The first button the page's own markup says submits something, as a snapshot target. */
export declare function submitTarget(entries: RefEntry[], info: InspectResult): RefEntry | undefined;
export declare function fillForm(s: ProbeSession, boxes: RefEntry[], text: string): Promise<boolean>;
export declare const PROBES: readonly Probe[];
export declare const probeById: (id: string) => Probe | undefined;
/** The probes whose keywords appear in a criterion. Whole words only, so "format" does not match "form". */
export declare function matchProbes(criterion: string): Probe[];
export interface ProbeResult {
    id: ProbeId;
    title: string;
    /** False when the app has nothing for this probe to act on (or the probe could not run). */
    applicable: boolean;
    note?: string;
    error?: string;
    actions: Action[];
    violations: Violation[];
    findings: ResultFinding[];
    screenshots: string[];
    /** A confirmed finding at or above the refute severity. */
    refuted: boolean;
}
export interface RunProbeOptions {
    baseUrl: string;
    chrome?: string;
    auth?: PreparedAuth;
    waitUntil?: WaitUntil;
    /** Where screenshots of confirmed failures go. */
    screenshotDir?: string;
    strictDetectors?: boolean;
}
/** Runs one probe in a fresh browser, then confirms whatever it found by replaying in another. */
export declare function runProbe(probe: Probe, o: RunProbeOptions): Promise<ProbeResult>;
