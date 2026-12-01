import type { Page } from '../driver/index.js';
export interface CookieInput {
    name: string;
    value: string;
    /** Without a domain the cookie is scoped to the base URL. */
    domain?: string;
    path?: string;
    /** Seconds since the epoch. -1 or absent means a session cookie. */
    expires?: number;
    httpOnly?: boolean;
    secure?: boolean;
    sameSite?: 'Strict' | 'Lax' | 'None';
}
export interface StorageState {
    cookies?: CookieInput[];
    origins?: {
        origin: string;
        localStorage?: {
            name: string;
            value: string;
        }[];
    }[];
}
export type LoginHook = (page: Page) => Promise<void>;
export interface AuthOptions {
    /** Path to a storage-state JSON file. */
    storageState?: string;
    cookies?: CookieInput[];
    headers?: Record<string, string>;
    /** Path to a login module, or the function itself. */
    login?: string | LoginHook;
}
export interface PreparedAuth {
    /** True when any of the four options was given. */
    active: boolean;
    /** Applies headers, cookies and localStorage, then runs the login hook. Call once per fresh page, before navigating. */
    apply(page: Page, baseUrl: string): Promise<void>;
}
/** Parses "Name: value". Never repeats the input in its error. */
export declare function parseHeader(raw: string): [string, string];
/**
 * JSON that is safe to embed in JavaScript source: escapes characters that could
 * end a script, open HTML, or terminate a line (CodeQL js/bad-code-sanitization).
 */
export declare function jsLiteral(value: unknown): string;
/** Reads and validates everything once, so a bad file fails before any browser starts. */
export declare function prepareAuth(o: AuthOptions): Promise<PreparedAuth>;
