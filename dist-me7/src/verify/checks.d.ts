import type { Page } from '../driver/index.js';
export type CheckSpec = {
    kind: 'fitsViewport';
    names: string[];
} | {
    kind: 'tabReachable';
} | {
    kind: 'focusVisible';
} | {
    kind: 'escaped';
} | {
    kind: 'notBlank';
} | {
    kind: 'backRestored';
    path: string;
    heading?: string;
} | {
    kind: 'singleSubmit';
    marker: string;
} | {
    kind: 'noFieldValue';
    text: string;
};
export interface CheckResult {
    passed: boolean;
    message?: string;
}
/** Injected as hostile input: if it comes back as live markup or runs, the page does not escape output. */
export declare const XSS_PAYLOAD = "<i id=\"okproof-xss\">okproof-xss</i><script>window.__okproofXss=1</script>";
export declare function describeCheck(c: CheckSpec): string;
export declare function runCheck(page: Page, c: CheckSpec): Promise<CheckResult>;
