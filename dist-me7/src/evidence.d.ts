import type { TestOutcome } from './ledger.js';
import type { ProofFile } from './proof.js';
export type EvidenceLevel = 0 | 1 | 2 | 3 | 4;
export declare const MAX_LEVEL: EvidenceLevel;
/** Required level when neither the proof line nor --min-level says otherwise. */
export declare const DEFAULT_MIN_LEVEL: EvidenceLevel;
/** The highest level a ledger read from disk can be credited with: only the gate, from this job's results, can attest E4. */
export declare const MAX_UNATTESTED_LEVEL: EvidenceLevel;
export declare const LEVEL_TITLES: Record<EvidenceLevel, string>;
/** Parses "3" or "E3" (for --min-level). Throws on anything else. */
export declare function parseLevel(text: string): EvidenceLevel;
/** A stored level as a valid level, or undefined for anything else (forged or missing). */
export declare function asLevel(v: unknown): EvidenceLevel | undefined;
/** What the proof line requires: its own `{E3}`, else the minimum level. */
export declare function requiredLevel(criterion: {
    level?: number;
}, minLevel?: EvidenceLevel): EvidenceLevel;
/** "E2/E3 ▰▰▱": achieved, required, and a bar as long as the requirement. */
export declare function formatLevel(level: number, required: number): string;
/** What adversarial evidence exists for one criterion. */
export interface Adversarial {
    /** `.okproof/verify-<n>.json` has verdict "held" for it. */
    verified?: boolean;
    /** A diff or revert file marks it proven-by-change or covered. */
    byChange?: boolean;
    /** The verifier ran but did not conclude: the outcome (max-steps, budget, ...). */
    inconclusive?: string;
}
/** Who produced an adversarial file: the GitHub Actions run that wrote it. Empty strings outside GitHub Actions. */
export interface ProducedStamp {
    runId: string;
    runAttempt: string;
    repository: string;
    sha: string;
}
/** The `produced` object every okproof job that writes verify-/diff-/revert-/mutate-<n>.json puts in the file. */
export declare function producedStamp(env?: NodeJS.ProcessEnv): ProducedStamp;
export interface AdversarialOptions {
    /**
     * The GitHub Actions job reading the files. Omitted: taken from GITHUB_ACTIONS / GITHUB_RUN_ID / GITHUB_RUN_ATTEMPT.
     * `false`: not in CI, whatever the environment says. In CI a file counts only when `produced` carries these exact values.
     */
    ci?: {
        runId: string;
        runAttempt: string;
    } | false;
}
/**
 * Reads the optional adversarial files for one proof file, and says which it ignored and why:
 *   verify-<n>.json  written by okproof verify; verdict "held" supports E3
 *   diff-<n>.json    written by okproof diff ({"criteriaHash", "produced", "criteria": [{"id", "status"}]}, or a "results" list/map)
 *   revert-<n>.json  same; the statuses "proven-by-change" and "covered" support E3
 * Every file must carry the proof file's criteriaHash, and in GitHub Actions a `produced` stamp with this job's run id
 * and attempt, so a file committed in a pull request supplies nothing. A missing, unreadable or malformed file simply
 * supplies no evidence (the gate reports a bad verify file itself).
 */
export declare function readAdversarialDetailed(dir: string, proof: ProofFile, options?: AdversarialOptions): Promise<{
    evidence: Map<string, Adversarial>;
    ignored: string[];
}>;
/** The evidence only; see readAdversarialDetailed for why a file was ignored. */
export declare function readAdversarial(dir: string, proof: ProofFile, options?: AdversarialOptions): Promise<Map<string, Adversarial>>;
/** Where the results came from. Both must hold for E4. */
export interface CiContext {
    /** The ledger was built from a results file read in this job (`gate --results`, or ingest in the Action). */
    resultsBound: boolean;
    /** `.okproof/` is identical to the base branch (the Action passes --proof-matches-base). */
    proofMatchesBase: boolean;
}
export interface EvidenceInput {
    id: string;
    /** The test-derived verdict, before the required level is applied. */
    base: 'met' | 'failed' | 'unproven' | 'untested';
    tests: TestOutcome[];
    /** Titles of passing tests that asserted nothing. */
    weak: string[];
    adversarial?: Adversarial;
    ci?: CiContext;
}
export interface EvidenceGrade {
    level: EvidenceLevel;
    /** gaps[i] says what is missing to reach level + 1 + i (so it is empty at E4). */
    gaps: string[];
}
/** The generic gap for level `k`, used when a stored ledger does not carry its own. */
export declare function genericGap(k: number, id: string): string;
/** Grades one criterion. Pure. */
export declare function gradeEvidence(i: EvidenceInput): EvidenceGrade;
/**
 * The level the gate credits an entry with. An entry with no `level` is a ledger from before
 * evidence levels: "met" counts as E2. Levels above E3 are credited only when `trusted`, that
 * is, when the ledger was rebuilt in this job from its results file.
 */
export declare function effectiveLevel(entry: {
    verdict?: string;
    level?: unknown;
}, trusted: boolean): EvidenceLevel;
/** The sentence a gate or status report gives for a criterion short of its required level. */
export declare function shortfall(id: string, entry: {
    level?: unknown;
    gaps?: unknown;
    verdict?: string;
}, level: EvidenceLevel, required: EvidenceLevel): string;
