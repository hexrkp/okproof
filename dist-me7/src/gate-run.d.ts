import type { EvidenceLevel } from './evidence.js';
import type { TagScope } from './tag-scope.js';
import { type LintRequest } from './trust.js';
export declare const GATE_JSON_VERSION = 1;
export interface RunGateOptions {
    format?: string;
    strictAssertions?: boolean;
    lint?: LintRequest;
    minLevel?: EvidenceLevel;
    proofMatchesBase?: boolean;
    tagScope?: TagScope;
    allowQuarantined?: boolean;
    /** Print one JSON document on stdout and nothing else (other lines go to stderr). */
    json?: boolean;
    /** Publish a GitHub check run (the Action sets it; outside GitHub Actions it does nothing). */
    checks?: boolean;
}
export declare function runGate(list: string[], opts: RunGateOptions): Promise<number>;
/** Issue numbers that have a proof file named for them in any of the folders. */
export declare function presentIssues(dirs: string[]): Promise<Set<string>>;
