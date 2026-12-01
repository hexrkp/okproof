import { type ProofFile } from './proof.js';
import { type Ledger } from './ledger.js';
import { type BuildExpectation } from './build-identity.js';
import { type EvidenceLevel } from './evidence.js';
export interface GateOptions {
    /** Pass when there is nothing to prove (no folder or no proof files). Default false. */
    allowEmpty?: boolean;
    /** Only check this issue (its proof file, ledger and verifier file). */
    issue?: string;
    /** Fail when verify-<issue>.json is missing for every proof file (also set per proof file with a {verify} heading flag). */
    requireVerify?: boolean;
    /** Ledgers rebuilt in memory from this job's test results (trust.ts). When set, committed ledgers are ignored. */
    ledgers?: Ledger[];
    /** Accept criteria whose tests also pass on the base commit (okproof diff). */
    allowPreexisting?: boolean;
    /** Accept criteria whose tests stay green when the change is reverted (okproof revert-check). */
    allowUncovered?: boolean;
    /** Accept criteria with surviving mutants (okproof revert-check --mutate). */
    allowSurvivors?: boolean;
    /** Evidence level required of a criterion whose proof line names none. Default E2. */
    minLevel?: EvidenceLevel;
    /** Issues the pull request links: each needs its own proof file, or the gate fails. */
    requireIssues?: string[];
    /** Fail when a proof file is not named for the issue its heading names (the CLI gate, the PR comment and MCP status all set it). */
    checkNames?: boolean;
    /** Results of `verify --replay-only` run in this job: every repro file needs a passing one (see replayProblems). */
    replays?: ReplayResults;
    /** Treat every repro file as a problem unless `replays` holds a passing result for it (implied when `replays` is given). */
    requireReplays?: boolean;
    /** The build the tests must have run against (default: OKPROOF_EXPECT_COMMIT / OKPROOF_EXPECT_URL). */
    expect?: BuildExpectation;
    /** Compare the proof folder with the base commit; a weakened criterion fails the gate unless `allow` (a reviewer approved it). */
    criteria?: {
        root: string;
        dirRel: string;
        baseSha: string;
        allow?: boolean;
    };
    /** Compare the tests with the base commit; a deleted, skipped or snapshot-rewritten test fails the gate unless `allow`. */
    tamper?: {
        root: string;
        baseSha: string;
        allow?: boolean;
    };
}
/** What `okproof verify --replay-only --json` writes: one entry per repro file replayed. */
export interface ReplayResults {
    /** ISO time the replays ran. */
    at?: string;
    results: {
        file: string;
        sha256?: string;
        criterionId: string;
        reproduced: boolean;
        aborted?: boolean;
        refused?: boolean;
    }[];
}
export interface GateResult {
    ok: boolean;
    /** One line per reason the gate failed. Empty when ok. */
    problems: string[];
    /** One line per proof file that passed or was checked, for the log. */
    notes: string[];
}
/** Why a ledger no longer describes its proof file, or undefined if it still does. */
export declare function staleness(proof: ProofFile, ledger: Ledger): string | undefined;
/** Reads the file `okproof verify --replay-only --json <file>` wrote. Throws a plain message when it is not that. */
export declare function readReplays(path: string): Promise<ReplayResults>;
/** One verdict everywhere: the proof-file checks that need more than one file, run for every caller that passes the options. */
export declare function evaluateGate(dir: string, options?: GateOptions): Promise<GateResult>;
/** A proof file must be named for the issue its heading names, or it can stand in for another issue. */
export declare function proofNameProblems(dir: string): Promise<string[]>;
/** Parses "142,143" (or "#142, #143") into issue numbers as strings. Throws on anything else. */
export declare function parseIssueList(list: string): string[];
/** One problem for each required issue that has no proof file named for it. */
export declare function requiredIssueProblems(dir: string, issues: string[]): Promise<string[]>;
