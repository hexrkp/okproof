import { type StaleTag } from './taghash.js';
import type { TestOutcome } from './ledger.js';
import { type WeakDetail } from './weak-signals.js';
export interface LintOptions {
    /** Project root: where test files are searched and where ".okproof" lives. Default ".". */
    dir?: string;
    /** Limit the scan: a directory, a file, or a simple glob such as "e2e/**\/*.spec.ts". */
    tests?: string;
    /** Folder holding proof files. Default "<dir>/.okproof". */
    proofDir?: string;
    /** Make "possibly unrelated" findings fail the run (result.ok false). Default false: advisory. */
    strictRelevance?: boolean;
    /** A test claiming more criteria than this is flagged (an error with strictRelevance). Default 3. */
    maxClaims?: number;
    /** 'suite': the runner's suite or class names count as tag sites (--tag-scope suite), so suite-level tags are not warned about. */
    tagScope?: 'test' | 'suite';
}
/** Default for LintOptions.maxClaims. */
export declare const DEFAULT_MAX_CLAIMS = 3;
export interface LintFinding {
    file: string;
    line: number;
    ids: string[];
    /** The line holding the tag, trimmed. */
    title: string;
    /** Why a test is weak: no assertion at all, or only trivial ones such as expect(true).toBe(true). */
    reason?: 'none' | 'trivial';
    /** For a trivial test, the specific kind (dead code, swallowed failure, constant comparison ...). */
    detail?: WeakDetail;
    /** The test's own title without its tags (the function name for Python). Used to match a runner's outcome. */
    name?: string;
}
export interface RelevanceFinding {
    file: string;
    line: number;
    id: string;
    /** The test's own title, without the tag. */
    test: string;
    criterion: string;
    /** Key words of the criterion the test body never mentions. */
    missing: string[];
}
export interface OverclaimFinding {
    file: string;
    line: number;
    ids: string[];
    test: string;
    max: number;
}
export interface LintResult {
    weak: LintFinding[];
    /** Tagged tests in which lint found at least one real, non-trivial assertion. */
    asserting: LintFinding[];
    /** Tests claiming more criteria than maxClaims. Advisory unless strictRelevance. */
    overclaims: OverclaimFinding[];
    /** Tagged tests whose body shares no key word with the criterion they claim. Advisory unless strictRelevance. */
    unrelated: RelevanceFinding[];
    /** Tags naming a criterion that no proof file lists. One finding per tag. */
    dangling: LintFinding[];
    /** Tags on a describe/suite/class with no tagged test inside it: runners report leaf test titles, so these claim nothing. Advisory. */
    suiteTagged: LintFinding[];
    /** Criterion ids no tagged test claims. */
    untested: {
        id: string;
        text: string;
    }[];
    /** Hashed tags ([okproof:1.2#a1b2]) whose criterion text has changed since (see taghash.ts). */
    staleTags: StaleTag[];
    filesScanned: number;
    notes: string[];
    lines: string[];
    /** True when there is no weak test and no dangling tag (and, with strictRelevance, no unrelated test). */
    ok: boolean;
}
export declare const MAX_FILE_BYTES = 1000000;
export declare const MAX_FILES = 5000;
/** True for a script file anywhere under a `__tests__/` folder. Plain string checks: a pattern with an open-ended run before the extension backtracks on a crafted path. */
export declare function inDunderTests(rel: string): boolean;
interface Scan {
    /** The scanned text with strings, comments and regex literals blanked. */
    code: string;
    /** Contents of the string and template literals met on the way (capped). */
    lits: string[];
    /** Absolute index where the scan stopped. */
    end: number;
}
/**
 * Walk JS/TS/Go source from `from`, tracking (), {}, [] depth outside strings,
 * template literals, comments and regex literals. Stops when depth falls below
 * the depth it had at `tagIdx` (the close of the test call), at EOF, or after
 * MAX_BODY_CHARS.
 */
export declare function scanBraces(src: string, from: number, tagIdx: number): Scan;
/** Blank Python strings (including triple-quoted) and # comments. */
export declare function stripPython(src: string, lits?: string[]): string;
interface FoundTest {
    line: number;
    title: string;
    ids: string[];
    weak: boolean;
    trivial: boolean;
    detail?: WeakDetail;
    /** The test's title or function name, without the tag. */
    name: string;
    /** Words (and stems) of the body, for the relevance check. */
    words: Set<string>;
    /** The tag is on a describe/suite/class, not on a leaf test. */
    suite?: boolean;
    /** Tags found inside the body of a suite-level tag. */
    inner?: number;
}
interface FileFindings {
    tests: FoundTest[];
    tags: {
        id: string;
        hash?: string;
        line: number;
        title: string;
    }[];
}
interface CScan {
    code: string;
    lits: string[];
    end: number;
    /** Text between the tag and the opening brace (annotations, modifiers, the declaration). */
    header: string;
}
export declare function scanCLike(src: string, tagIdx: number): CScan | undefined;
export declare function analyzeSource(src: string, python: boolean, clike?: boolean): FileFindings;
/** Longest glob accepted for --tests. */
export declare const MAX_GLOB_CHARS = 512;
/**
 * Match a "/"-separated relative path against a glob: "*" (not across "/"), "?",
 * a "**" segment (any number of directories, including none), literal text.
 * No regular expression is built from the pattern. Throws when the pattern is
 * longer than MAX_GLOB_CHARS. Work is bounded by segments(pattern) * segments(path).
 */
export declare function globMatch(glob: string, path: string): boolean;
/** Text of a regular file of at most MAX_FILE_BYTES; undefined for a symlink, a special file or one over the cap (counted on the bytes actually read). */
export declare function readCapped(path: string): Promise<string | undefined>;
/** Test files under `root`: every test file, or the ones a directory, file or glob names. Notes say when the scan stopped early. */
export declare function discoverTestFiles(root: string, tests?: string): Promise<{
    files: string[];
    notes: string[];
}>;
export declare function lintTests(options?: LintOptions): Promise<LintResult>;
/**
 * How a test the lint read (its own title, tags removed) matches a runner's outcome title.
 * 'exact': the same title. 'near': the runner added a describe prefix ("suite > name", "suite name") or a
 * parameter/subtest suffix ("name[1]", "name/sub"). Never a plain substring: a weak test called "login"
 * must not match the strong test "login works".
 */
export declare function matchTestName(name: string, title: string): 'exact' | 'near' | undefined;
/**
 * Mark the outcomes lint found weak as having asserted nothing (assertions = 0),
 * so their criterion becomes "unproven" instead of "met". Matched by the
 * [okproof:<id>] tag plus the test title: the outcome must claim one of the
 * finding's ids and its title (tags removed) must contain the finding's test
 * name, or the other way round. A runner's own assertion count is the authority:
 * a count above zero stands, except for a test lint calls trivial. Returns new
 * outcomes; the input is not changed.
 */
export declare function applyLintToOutcomes(outcomes: TestOutcome[], weak: LintFinding[], asserting?: LintFinding[]): {
    outcomes: TestOutcome[];
    marked: string[];
    upgraded: string[];
};
export interface LintOutcomesOptions {
    /** Project root to scan for test files. Default ".". */
    dir?: string;
    /** Limit the scan to a path or glob. Default: every test file under dir. */
    tests?: string;
    /** Folder holding proof files. */
    proofDir?: string;
    strictRelevance?: boolean;
    maxClaims?: number;
    tagScope?: 'test' | 'suite';
}
export interface LintOutcomesResult {
    outcomes: TestOutcome[];
    /** Titles of outcomes marked weak by lint. */
    marked: string[];
    /** Titles whose unknown assertion count lint replaced with a positive one (it found a real assertion). */
    upgraded: string[];
    lint: LintResult;
    /** Human lines: one per marked test, plus advisory relevance warnings. */
    lines: string[];
    /** False only with strictRelevance and an unrelated test. */
    ok: boolean;
}
/** Run lint and apply its weak findings to `outcomes`. Relevance stays advisory unless strictRelevance. */
export declare function lintOutcomes(outcomes: TestOutcome[], options?: LintOutcomesOptions): Promise<LintOutcomesResult>;
export {};
