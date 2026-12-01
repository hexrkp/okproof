import type { Page } from '../driver/index.js';
import { type CheckSpec } from './checks.js';
export interface Target {
    role: string;
    name: string;
    /** Index among elements with the same role and name, in snapshot order. */
    nth: number;
}
export type Action = {
    type: 'goto';
    url: string;
} | ({
    type: 'click';
    ref?: string;
} & Target) | ({
    type: 'type';
    ref?: string;
    text: string;
} & Target) | ({
    type: 'dblclick';
    ref?: string;
} & Target) | {
    type: 'press';
    key: string;
} | {
    type: 'setViewport';
    width: number;
    height: number;
} | {
    type: 'reload';
} | {
    type: 'back';
} | {
    type: 'forward';
} | {
    type: 'offline';
    on: boolean;
} | {
    type: 'assertText';
    text: string;
    present: boolean;
} | {
    type: 'assertUrl';
    includes: string;
} | {
    type: 'assertNoProblems';
} | {
    type: 'assertCheck';
    check: CheckSpec;
};
export declare const ASSERTIONS: Set<"assertCheck" | "assertNoProblems" | "assertText" | "assertUrl" | "back" | "click" | "dblclick" | "forward" | "goto" | "offline" | "press" | "reload" | "setViewport" | "type">;
export declare const isAssertion: (a: Action) => boolean;
export interface RefEntry {
    ref: string;
    role: string;
    name: string;
    nth: number;
}
/** Reads every interactive element out of snapshot text, with its role, name and nth. */
export declare function parseSnapshotRefs(text: string): RefEntry[];
export declare function describeTarget(t: Target): string;
export interface ExecResult {
    /** False when the action itself could not run (element missing, navigation failed). */
    ran: boolean;
    error?: string;
    /** Set for assertions: whether it held. */
    passed?: boolean;
    /** Set for failed assertions: what was observed. */
    message?: string;
    /** True when the action was refused because it would leave (or has left) the app origin. */
    refusedOrigin?: boolean;
}
/** True when a control's accessible name says it deletes, pays, transfers or cancels something. Heuristic, linear, no regex from input. */
export declare function isDestructiveName(name: string): boolean;
/** Whether read-only mode is the default for `execute` and the link checker. */
export declare function isReadOnlyDefault(): boolean;
/** Lets clicks and redirects leave the app origin (--allow-external-navigation). Off by default. */
export declare function setAllowExternalNavigationDefault(on: boolean): void;
/** Sets whether `execute` refuses destructive clicks when the context does not say. The CLI turns it on in CI. */
export declare function setReadOnlyDefault(on: boolean): void;
export interface ExecContext {
    /** Refuse clicks on controls named like delete, remove, pay, transfer or cancel subscription. Default: setReadOnlyDefault(). */
    readOnly?: boolean;
    /** Permit actions to leave the app origin. Default: setAllowExternalNavigationDefault(). */
    allowExternalNavigation?: boolean;
    baseUrl: string;
    /** Live mode trusts action.ref from the latest snapshot; replay resolves by role+name. */
    resolveByLabel: boolean;
}
/** Stores same-origin URLs as paths so a repro is portable between environments. */
export declare function normalizeUrl(url: string, baseUrl: string): string;
export declare function pageText(page: Page): Promise<string>;
/** Runs one action. Never throws for ordinary failures: they come back in the result. */
export declare function execute(page: Page, action: Action, ctx: ExecContext): Promise<ExecResult>;
