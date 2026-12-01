import { type Ledger, type TestOutcome } from './ledger.js';
import { type RunAssessment } from './build-identity.js';
import { type EvidenceLevel } from './evidence.js';
export interface FinalizeOptions {
    /** Folder holding proof files. Default ".okproof". */
    dir?: string;
    /** Only check this issue's proof file. Default: every proof file in dir. */
    issue?: string;
    /** Post the ledger as a PR comment and job summary in GitHub Actions. Default true. */
    github?: boolean;
    /**
     * Treat a test whose assertion count is unknown as weak (unproven).
     * Default: true only when OKPROOF_STRICT_ASSERTIONS=1.
     */
    strictAssertions?: boolean;
    /** sha256 of the results file, recorded in each ledger as results_sha256. */
    resultsSha256?: string;
    /** Level required of a criterion whose proof line names none. Default E2. */
    minLevel?: EvidenceLevel;
    /** The .okproof/ folder is identical to the base branch (the Action sets it); with a results file this allows E4. */
    proofMatchesBase?: boolean;
    /** Which results files were read and where the run came from; written into each ledger. */
    ledgerExtra?: Pick<Ledger, 'results' | 'run'>;
    /** Issues the pull request links; each needs a proof file or the comment says "not proven" (same verdict as okproof gate). */
    requireIssues?: string[];
    /** Build identity and completeness of the results (assessRun). Default: environment only. */
    run?: RunAssessment;
}
export interface FinalizeResult {
    ledgers: Ledger[];
    /** Human-readable lines for the runner's output. */
    lines: string[];
}
export declare function finalize(outcomes: TestOutcome[], options?: FinalizeOptions): Promise<FinalizeResult>;
