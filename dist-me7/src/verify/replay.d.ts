import type { Page } from '../driver/index.js';
import { type Action } from './actions.js';
import { type Finding } from './detectors.js';
export interface StepResult {
    index: number;
    action: Action;
    ran: boolean;
    error?: string;
    /** Assertions only. */
    passed?: boolean;
    message?: string;
}
export interface ReplayResult {
    steps: StepResult[];
    findings: Finding[];
    /** Index of the first action that could not run (the replay stops there), if any. */
    abortedAt?: number;
    abortReason?: string;
    /** True when the replay stopped because an action tried to leave the app origin (a crafted or stale repro). */
    refusedOrigin?: boolean;
    /** Assertion index to whether it failed, for every assertion that ran. */
    assertionFailed: Map<number, boolean>;
}
export interface ReplayOptions {
    baseUrl: string;
    checkLinks?: boolean;
    /** Called right after an assertion fails, e.g. to take a screenshot. */
    onAssertionFailed?: (index: number, page: Page) => Promise<void>;
}
export declare function replay(actions: Action[], page: Page, opts: ReplayOptions): Promise<ReplayResult>;
