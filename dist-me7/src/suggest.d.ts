export interface Candidate {
    title: string;
    /** Where the test is, when it was found in source. */
    file?: string;
    line?: number;
    /** Share of the criterion's key words the test's name mentions (0 to 1). */
    score: number;
    shared: string[];
    /** The tag to add to the test's title. */
    tag: string;
}
export interface Suggestion {
    id: string;
    text: string;
    candidates: Candidate[];
}
export interface TestName {
    title: string;
    file?: string;
    line?: number;
    words: Set<string>;
}
export declare function testName(title: string, file?: string, line?: number): TestName;
/** Candidate tests for each criterion, best first. A candidate must share at least one key word, and a criterion with no key word gets none. */
export declare function rankSuggestions(criteria: {
    id: string;
    text: string;
}[], tests: TestName[], max?: number): Suggestion[];
/** Test names declared in one source file: JS/TS test( and it(, Python def test_, Go func Test, Java/Kotlin/C# methods after a test attribute. Line scan, linear. */
export declare function scanTestNames(src: string, file: string): TestName[];
export interface SuggestOptions {
    dirs: string[];
    /** Results files or globs: untagged test names in them are candidates, and a criterion any result claims is not suggested for. */
    results?: string[];
    /** Directory, file or glob of test sources to scan for candidates. Default: every test file under cwd. */
    tests?: string;
    cwd?: string;
    max?: number;
    format?: string;
}
export interface SuggestResult {
    suggestions: Suggestion[];
    notes: string[];
}
export declare function suggestTests(o: SuggestOptions): Promise<SuggestResult>;
/** Plain-text lines for the CLI and the MCP tool. */
export declare function renderSuggestions(r: SuggestResult): string[];
