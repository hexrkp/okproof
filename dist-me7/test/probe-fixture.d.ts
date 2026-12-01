export interface Bugs {
    /** Says "Saved" but the server forgets the note. */
    lose?: boolean;
    /** The submit button can be clicked twice and each click is sent. */
    dup?: boolean;
    /** A 640px-wide banner, so a phone scrolls sideways. */
    overflow?: boolean;
    /** "Buy now" is a div with an onclick: Tab never reaches it. */
    unreachable?: boolean;
    /** Focus outlines removed, nothing in their place. */
    noFocus?: boolean;
    /** Notes are put into the page as HTML. */
    xss?: boolean;
    /** Fetch failures are not caught: an uncaught promise rejection offline. */
    crashOffline?: boolean;
    /** Fetch failures wipe the page. */
    blankOffline?: boolean;
    /** A client-side link that pushes history but never restores on Back. */
    backBug?: boolean;
    /** The server answers 500 to long notes. */
    error500?: boolean;
    /** A "Pay now" button that collapses to nothing on a phone. */
    collapse?: boolean;
}
export interface ProbeApp {
    url: string;
    items: string[];
    posts: number;
    close(): Promise<void>;
}
export declare function startProbeApp(bugs?: Bugs): Promise<ProbeApp>;
/** A clean page that uses patterns a naive check would flag: none of this is a bug. */
export declare function startAwkwardApp(): Promise<{
    url: string;
    close(): Promise<void>;
}>;
