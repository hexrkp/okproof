import { type CriteriaChange } from './criteria-diff.js';
import { type EvidenceLevel } from './evidence.js';
import type { TagScope } from './tag-scope.js';
import { type LintRequest } from './trust.js';
export interface ReviewTest {
    title: string;
    status: string;
    assertions?: number;
    file?: string;
    line?: number;
    /** True when this test's file differs from the base in this pull request. Undefined without a base. */
    changed?: boolean;
}
export interface ReviewRow {
    issue: string;
    id: string;
    text: string;
    /** What the pull request did to this criterion, when it changed one. */
    change?: string;
    was?: string;
    verdict: string;
    level?: number;
    required?: number;
    tests: ReviewTest[];
    flags: string[];
}
export interface Review {
    schemaVersion: 1;
    base?: string;
    rows: ReviewRow[];
    /** Notes about the results files themselves (for example that retries are invisible in Playwright's JUnit output). */
    warnings: string[];
    /** Criteria changes with no row to attach to (removed criteria). */
    removed: CriteriaChange[];
}
export interface ReviewOptions {
    dirs: string[];
    results: string[];
    /** The branch the pull request merges into. Without it the criteria-diff and "test changed" columns are blank. */
    base?: string;
    format?: string;
    cwd?: string;
    lint?: LintRequest;
    /** The floor the gate is run with (`--min-level`): levels, required levels and level changes are judged against it. Default E2. */
    minLevel?: EvidenceLevel;
    /** `.okproof/` matches the base branch (allows E4), exactly as for the gate. */
    proofMatchesBase?: boolean;
    tagScope?: TagScope;
    allowQuarantined?: boolean;
    strictAssertions?: boolean;
}
export declare function buildReview(opts: ReviewOptions): Promise<Review>;
/** One markdown table cell: backslashes first (so the escape added for a pipe is not undone by a backslash already there), then pipes, then `<` (text from a pull request must not become HTML in the summary), then line breaks. */
export declare const cell: (s: string) => string;
export declare function renderReviewMarkdown(r: Review): string;
