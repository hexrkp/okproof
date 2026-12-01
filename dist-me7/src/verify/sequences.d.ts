import { type Page, type WaitUntil } from '../driver/index.js';
import { type Action } from './actions.js';
import { type PreparedAuth } from './auth.js';
import { type Probe, type ProbeId, type ProbeResult, type RunProbeOptions } from './probes.js';
import type { ReplayResult } from './replay.js';
export type ActorAction = Action & {
    actor?: string;
};
export declare const hasActors: (actions: Action[]) => boolean;
export declare const SEQUENCES: readonly Probe[];
/** Sequence ids whose keywords appear in a criterion (whole words). */
export declare function matchSequences(criterion: string): ProbeId[];
/** True when the criterion is about isolation between visitors, which makes seeing another's records a finding. */
export declare const wantsIsolation: (criterion: string) => boolean;
export declare const sequenceById: (id: string) => Probe | undefined;
/** Replays actor-tagged actions, one fresh browser context per actor, in one fresh Chrome. */
export declare function replayWithActors(actions: Action[], o: {
    baseUrl: string;
    chrome?: string;
    waitUntil?: WaitUntil;
    auth?: PreparedAuth; /** The second actor's own identity; absent means actor B uses `auth` too. */
    authB?: PreparedAuth;
}): Promise<ReplayResult>;
/**
 * The replay loop itself, with the page for each actor supplied by `pageFor` (called once per actor). Every goto is held to the
 * app origin exactly as replay() does: a repro file is repository data and must not steer a browser to another host.
 */
export declare function replayActorActions(actions: Action[], baseUrl: string, pageFor: (actor: string) => Promise<Page>): Promise<ReplayResult>;
/** Runs the two-actor check in a fresh Chrome (two contexts), then confirms any finding by replaying in another. */
export declare function runTwoActors(o: RunProbeOptions & {
    isolated?: boolean;
    authB?: PreparedAuth;
}): Promise<ProbeResult>;
