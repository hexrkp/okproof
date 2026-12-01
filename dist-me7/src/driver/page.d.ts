import { Cdp } from './cdp.js';
import { type LaunchedChrome, type LaunchOptions } from './launch.js';
import { type Snapshot } from './snapshot.js';
export interface Problems {
    console: string[];
    network: string[];
}
/** What goto/reload wait for. 'load' is the default. */
export type WaitUntil = 'load' | 'domcontentloaded' | 'networkidle';
export declare const WAIT_UNTIL_VALUES: readonly WaitUntil[];
/** A request the page made, as the driver saw it. */
export interface RequestRecord {
    method: string;
    url: string;
    postData?: string;
}
/** Most entries kept per problem log; later ones are counted, not stored (detector cursors index into the arrays). */
export declare const MAX_PROBLEM_ENTRIES = 500;
/** Appends `item` unless the log is full. Returns false when it was dropped. */
export declare function pushCapped(log: string[], item: string, max?: number): boolean;
export declare class Browser {
    readonly cdp: Cdp;
    private readonly chrome;
    private readonly waitUntil;
    private readonly pages;
    private constructor();
    static launch(opts?: LaunchOptions & {
        waitUntil?: WaitUntil;
    }): Promise<Browser>;
    get process(): LaunchedChrome['process'];
    newPage(): Promise<Page>;
    close(): Promise<void>;
}
export declare class Page {
    private readonly cdp;
    readonly targetId: string;
    readonly sessionId: string;
    private refs;
    private readonly problemLog;
    private droppedProblems;
    private addProblem;
    private readonly requestUrls;
    private readonly inflight;
    private lastNetworkAt;
    private readonly requestLog;
    /** What goto and reload wait for when the call does not say. */
    waitUntil: WaitUntil;
    constructor(cdp: Cdp, targetId: string, sessionId: string);
    /** Enables the domains the driver needs and starts collecting problems. */
    init(): Promise<void>;
    private send;
    /**
     * Lets `rewrite` change the headers of every request this page makes (Fetch domain), per request URL.
     * Return the full header list to send, or undefined to leave the request alone. Used to add credentials
     * to requests for the app's own origin only; Network.setExtraHTTPHeaders would add them to every host.
     */
    rewriteRequestHeaders(rewrite: (url: string, headers: Record<string, string>) => Record<string, string> | undefined): Promise<void>;
    /** Raw DevTools Protocol command on this page's session, for things the driver has no method for (cookies, headers, ...). */
    command<T = any>(method: string, params?: Record<string, unknown>): Promise<T>;
    /**
     * Starts a navigation and waits for the chosen event. A timeout throws an error that says what
     * was being waited for and what to try instead.
     */
    private navigateAndWait;
    goto(url: string, opts?: {
        timeoutMs?: number;
        waitUntil?: WaitUntil;
    }): Promise<void>;
    reload(opts?: {
        timeoutMs?: number;
        waitUntil?: WaitUntil;
    }): Promise<void>;
    /** Goes back one history entry. Returns false when there is nothing to go back to. */
    back(): Promise<boolean>;
    /** Goes forward one history entry. Returns false when there is nothing to go forward to. */
    forward(): Promise<boolean>;
    setViewport(width: number, height: number): Promise<void>;
    setOffline(offline: boolean): Promise<void>;
    snapshot(): Promise<Snapshot>;
    private backendId;
    click(ref: string): Promise<void>;
    /** Two clicks in the same tick, as a fast double click (no waiting between them). */
    doubleClick(ref: string): Promise<void>;
    /** Requests the page has made so far (method, url, post body when small). */
    requests(): RequestRecord[];
    private clickTimes;
    type(ref: string, text: string): Promise<void>;
    press(key: string): Promise<void>;
    evaluate<T = unknown>(expression: string): Promise<T>;
    screenshot(): Promise<Buffer>;
    url(): Promise<string>;
    title(): Promise<string>;
    /** How many problem entries were ignored because a log was full. */
    problemsDropped(): number;
    problems(): Problems;
    close(): Promise<void>;
}
