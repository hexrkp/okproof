import { type ProofFile } from './proof.js';
import { type BuildCheck, type RunAssessment } from './build-identity.js';
import { type Adversarial, type CiContext, type EvidenceLevel } from './evidence.js';
/**
 * met       every claiming test passed and at least one made a real assertion
 * failed    a claiming test failed, was skipped, timed out, ...
 * flaky     the claiming tests passed only after a retry (or were reported flaky): not met, shown apart from failed
 * unproven  claiming tests passed, but none of them asserted anything
 * untested  no test claims it
 * insufficient  the tests would make it met, but its evidence level is below the level it requires
 * partial   no test claims it, in a run that looks incomplete (missing testcases, abort marker, summary mismatch)
 * wrong-build  the results were recorded against a different build than the one expected (--expect-commit)
 */
export type Verdict = 'met' | 'failed' | 'unproven' | 'untested' | 'insufficient' | 'flaky' | 'partial' | 'wrong-build';
export declare const VERDICTS: readonly Verdict[];
/** The ledger format okproof writes. */
export declare const LEDGER_SCHEMA_VERSION: 1;
export interface TestOutcome {
    title: string;
    /** Runner result status: passed | failed | flaky | timed-out | skipped | ... */
    status: string;
    /** Trace or video path backing the verdict. */
    evidence?: string;
    /** Assertions the test made. Undefined means the runner did not say. */
    assertions?: number;
    /** Set by lint: criterion ids this test claims but shares no key word with. Such a test cannot lift those criteria to E2. */
    unrelatedTo?: string[];
    /** JUnit classname, when the runner gave one. Part of the key that merges result files. */
    /** Set by quarantine: a flaky test an active, unexpired .okproof/quarantine.json entry covers. */
    quarantined?: {
        owner: string;
        expires: string;
    };
    classname?: string;
    /** Source file the runner reported for the test (JUnit file attribute, CTRF filePath). */
    file?: string;
    /** Enclosing suite names, outermost first, joined with " > " (JUnit testsuite name, CTRF suite). */
    suite?: string;
}
export interface LedgerEntry {
    id: string;
    text: string;
    verdict: Verdict;
    tests: TestOutcome[];
    /** Titles of passing tests that asserted nothing. */
    weak?: string[];
    /** Evidence level achieved (E0-E4). Absent on ledgers written before evidence levels. */
    level?: EvidenceLevel;
    /** Evidence level the proof line (or --min-level) required when the ledger was built. */
    required?: EvidenceLevel;
    /** gaps[i] is what is missing to reach level + 1 + i. */
    gaps?: string[];
    /** Flaky tests set aside by the quarantine file (--allow-quarantined). They stay in `tests`, but never count as evidence. */
    quarantined?: {
        title: string;
        owner: string;
        expires: string;
    }[];
    /** Why the verdict is partial or wrong-build, in plain words. */
    reason?: string;
}
export interface Ledger {
    /** Format of this file. Written as 1 by current okproof; absent on older ledgers. A greater value is refused. */
    schemaVersion?: 1;
    issue: string;
    title: string;
    entries: LedgerEntry[];
    /** True only when every criterion is met. Untested and unproven never count as a pass. */
    proven: boolean;
    /** sha256 of the results file okproof ingest read. Absent on ledgers not written by ingest. */
    results_sha256?: string;
    /** sha256 of the proof file text the ledger was built from. */
    proof_sha256?: string;
    /** Every results file read, with its sha256. Absent on ledgers written before multi-file ingest. */
    results?: {
        path: string;
        sha256: string;
    }[];
    /**
     * Which run wrote the ledger. `commit`, `run_id` and `at` are written by every build; `id` (run id with attempt), `sha` and
     * `timestamp` carry the same facts under the names the multi-file ingest used. Readers accept either set.
     */
    run?: {
        commit?: string;
        run_id?: string;
        at?: string;
        id?: string;
        sha?: string;
        timestamp?: string;
    };
    /** Build identity check, present only when an expectation was given. */
    build?: BuildCheck;
    /** Why the run looks incomplete, present only when it does. */
    incomplete?: string[];
}
export interface LedgerOptions {
    /** Treat a test whose assertion count is unknown as weak. Default false. */
    strictAssertions?: boolean;
    /** Level required of a criterion whose proof line names none. Default E2. */
    minLevel?: EvidenceLevel;
    /** Adversarial evidence per criterion id (see readAdversarial). */
    adversarial?: Map<string, Adversarial>;
    /** Where the results came from; both parts must hold for E4. */
    ci?: CiContext;
    /** Build identity and completeness of the run (see build-identity.ts). */
    run?: RunAssessment;
}
/** A test is weak when it is known to assert nothing (or, in strict mode, when that is not known). */
export declare function isWeak(outcome: TestOutcome, strict?: boolean): boolean;
export declare function buildLedger(proof: ProofFile, outcomes: TestOutcome[], options?: LedgerOptions): Ledger;
/** Human label for a verdict, shared by the markdown ledger and other renderers. */
export declare function verdictLabel(verdict: Verdict): string;
/**
 * Makes untrusted text (criterion text, test titles, evidence) safe inside one markdown table cell of a
 * comment the bot authors: line breaks and tabs become spaces, other control characters are dropped,
 * and anything that could start HTML, a mention, code, a link or an image, or a new column is escaped.
 * Backslashes go first so the escape added for a pipe is not undone by a backslash already there
 * (CodeQL js/incomplete-sanitization).
 */
export declare function safeCell(s: string): string;
export interface RenderLedgerOptions {
    /** Evidence cells link to this URL (the CI run). Must already be a validated https URL. */
    evidenceUrl?: string;
}
export declare function renderLedgerMarkdown(ledger: Ledger, options?: RenderLedgerOptions): string;
/**
 * Checks a parsed ledger file field by field, for every field okproof writes, before anything trusts it.
 * Never throws. `proven` must agree with the entries (true only when every verdict is met): a ledger that
 * contradicts itself is invalid, not "partly right". A missing schemaVersion (older ledger) is accepted;
 * a number above the one this build writes is refused.
 */
export declare function validateLedger(value: unknown): {
    ok: true;
    ledger: Ledger;
} | {
    ok: false;
    problems: string[];
};
/** JSON.parse then validateLedger, for text read from a ledger file. Never throws. */
export declare function parseLedgerText(text: string): {
    ok: true;
    ledger: Ledger;
} | {
    ok: false;
    problems: string[];
    invalidJson: boolean;
};
