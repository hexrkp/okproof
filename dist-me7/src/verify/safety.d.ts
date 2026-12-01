/** True when `link` parses to exactly `origin`, with no userinfo. Rejects look-alike prefixes such as `http://x.test.evil.test`. */
export declare function isSameOriginUrl(link: string, origin: string): boolean;
/** True when navigating to `url` (resolved against `appOrigin`) stays on the app origin. */
export declare function isSameOriginNavigation(appOrigin: string, url: string): boolean;
/**
 * The refusal text for a goto from a repro file that would leave the app origin, or undefined when it stays.
 * One check for every replay path (plain and with actors): a repro is repository data and must not steer the browser to another host.
 */
export declare function gotoOriginRefusal(baseUrl: string, url: string): string | undefined;
export declare function isStateChangingPath(pathname: string): boolean;
/** True for loopback, link-local and private-range hosts (as `URL.hostname` spells them). */
export declare function isPrivateHost(hostname: string): boolean;
/**
 * Validates a base URL for verify/replay. It must parse and be http: or https:. A base URL that came from a
 * repro file (data anyone with commit access can edit) and not from --url may not name a loopback, link-local
 * or private host: that would let a crafted repro point the browser (and its screenshots) at internal services.
 */
export declare function validateBaseUrl(raw: string, opts?: {
    fromRepro?: boolean;
    label?: string;
}): URL;
/** What gets stored in committed .okproof files: origin plus path. No query, fragment or userinfo. */
export declare function sanitizeBaseUrl(raw: string): {
    stored: string;
    stripped: string[];
};
/** A warning for stderr when --url carries a query or userinfo that would otherwise land in the committed files, else undefined. */
export declare function baseUrlWarning(raw: string): string | undefined;
export declare const MAX_STEPS_LIMIT = 200;
/** --max-steps: an integer from 1 to 200. Throws a plain message otherwise. */
export declare function parseMaxSteps(text: string | undefined, fallback?: number): number;
/** --budget-tokens: a non-negative integer (0 means no limit). Throws a plain message otherwise. */
export declare function parseBudgetTokens(text: string | undefined, fallback?: number): number | undefined;
/** True when the next model call should not be issued: tokens used plus what the previous call cost would pass the budget. */
export declare function budgetWouldBeExceeded(used: number, lastCallTokens: number, budget: number): boolean;
export declare const VIEWPORT_MIN = 200;
export declare const VIEWPORT_MAX = 4000;
export declare function viewportInRange(width: unknown, height: unknown): boolean;
export declare const TIMEOUT_MIN_SECONDS = 10;
export declare const TIMEOUT_MAX_SECONDS = 7200;
/** --timeout: whole seconds from 10 to 7200 for the whole run; 0 or absent means no overall limit. Throws a plain message otherwise. */
export declare function parseTimeoutSeconds(text: string | undefined): number;
/** True when more than `seconds` have passed between `startMs` and `nowMs`. 0 or less means no limit. */
export declare function deadlineExceeded(startMs: number, nowMs: number, seconds: number | undefined): boolean;
/** Every `Name: value` given with `flag` (for example --header or --header-b), as a record. A bad value never echoes the input. */
export declare function collectHeaders(list: string[], flag: string): Record<string, string>;
export interface IdentitySpec {
    storageState?: string;
    headers?: Record<string, string>;
    login?: unknown;
}
/**
 * A warning when both actors of the two-actors check would sign in as the same identity (so its cross-account
 * isolation verdict compares two sessions of one account), else undefined. Anonymous runs (no credentials at all)
 * are the normal two-visitors case and do not warn.
 */
export declare function sameIdentityWarning(a: IdentitySpec | undefined, b: IdentitySpec | undefined): string | undefined;
/** Strips CR, LF and other control characters (and line or paragraph separators) and caps the length, for text that is put on one line of a prompt. */
export declare function oneLine(text: string, max?: number): string;
