/** Helpers shared by every script: a control's accessible-ish name, and whether it is actually shown. */
export declare const DOM_HELPERS: string;
export interface InspectResult {
    /** Buttons that look like they submit something, by name. Destructive ones are left out. */
    submits: string[];
    /** Visible same-origin links that go to another page, in document order. */
    links: {
        name: string;
        href: string;
        nth: number;
    }[];
    /** Names of controls that are visible and on screen at the current viewport. */
    controls: string[];
    heading: string;
    path: string;
}
export declare const INSPECT_SCRIPT: string;
