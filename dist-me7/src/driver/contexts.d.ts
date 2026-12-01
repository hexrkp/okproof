import { Page, type Browser, type WaitUntil } from './page.js';
export declare class BrowserContext {
    private readonly browser;
    readonly id: string;
    private readonly waitUntil;
    private readonly pages;
    private disposed;
    constructor(browser: Browser, id: string, waitUntil: WaitUntil);
    /** Opens a blank page in this context. */
    newPage(): Promise<Page>;
    /** Closes the context and every page in it. Safe to call twice. */
    dispose(): Promise<void>;
}
/** A new incognito-style context in `browser`. */
export declare function newBrowserContext(browser: Browser, waitUntil?: WaitUntil): Promise<BrowserContext>;
