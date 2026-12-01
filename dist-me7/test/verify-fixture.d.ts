import type { Msg } from '../src/verify/model.js';
/** Skip reason for tests that need `okproof verify` to get past its Node 22 check (global WebSocket). */
export declare const needsNode22: string | false;
export declare const skip: string | boolean;
export interface Fixture {
    url: string;
    close(): Promise<void>;
}
/**
 * Routes:
 *  /       a Notes form. "Save" shows "Saved" but the server only keeps the note when `persist` is true.
 *  /flaky  says "loading" the first time it is requested and "ready" ever after.
 *  /order  two buttons whose DOM order swaps on every request.
 */
export declare function startApp(opts: {
    persist: boolean;
}): Promise<Fixture>;
/** Text of the most recent thing the model was shown (user text or the first tool result). */
export declare function lastShown(messages: Msg[]): string;
/** Finds the ref of an element in the latest snapshot the model saw, e.g. refOf(msgs, 'button', 'Save'). */
export declare function refOf(messages: Msg[], role: string, name: string): string;
