export interface ResultsMeta {
    format: 'junit' | 'ctrf';
    /** Testcases actually present. */
    testcases: number;
    /** What the file's own summary says (JUnit tests= on the outer suite(s), CTRF results.summary.tests). */
    declared?: number;
    /** Plain-language reasons the file looks cut off: an abort marker, or XML that ends inside an open suite. */
    truncated: string[];
    /** Name of a testcase left open when the file ends: it may have been killed mid-run, so its pass is not trusted. */
    openCase?: string;
    /** Build identity carried by the file itself. */
    commit?: string;
    url?: string;
}
export declare function inspectJUnit(xml: string): ResultsMeta;
export declare function inspectCtrf(text: string): ResultsMeta;
/** Same format guess as parseResults: an explicit format, else .json or a leading "{" means CTRF. */
export declare function inspectResults(text: string, file: string, format?: string): ResultsMeta;
export interface Completeness {
    partial: boolean;
    reasons: string[];
    /** Titles of tests whose result cannot be trusted because the report ends inside them. */
    interrupted?: string[];
}
/** Baseline: a whole number (the testcases a complete run has), or a path to an earlier results file. */
export declare function resolveBaseline(value: string | undefined): Promise<number | undefined>;
/** Why a run looks incomplete. Conservative: only the signals below, each stated plainly. */
export declare function assessCompleteness(meta: ResultsMeta | undefined, baseline?: number): Completeness;
