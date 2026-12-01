import { type FinalizeOptions } from './finalize.js';
interface PwTestCase {
    title: string;
    titlePath(): string[];
    id?: string;
    location?: {
        file?: string;
    };
}
interface PwStep {
    category?: string;
    steps?: PwStep[];
}
/**
 * Count Playwright `expect` steps (soft assertions included) in a result's step
 * tree. Undefined when the result carries no step list, so the count is unknown.
 */
export declare function countAssertions(steps: unknown): number | undefined;
interface PwTestResult {
    steps?: PwStep[];
    status: 'passed' | 'failed' | 'timedOut' | 'skipped' | 'interrupted';
    retry: number;
    duration: number;
    attachments: Array<{
        name: string;
        path?: string;
        contentType: string;
    }>;
}
/**
 * The describe titles between the file and the test. Playwright's titlePath() is [root, project, file, ...describes, test],
 * so the project and file entries must never be read for tags (a file called "[okproof:7.card].spec.ts" would otherwise
 * claim the criterion for every test in it). The file entry is found by the test's own file path; without it, none are read.
 */
export declare function describeTitles(titlePath: string[], file?: string): string[];
/**
 * The title okproof reads tags from: the test's own title, plus any [okproof:...] tag on an enclosing describe
 * (a tag on a describe covers the tests inside it).
 */
export declare function titleWithSuiteTags(title: string, titlePath: string[], file?: string): string;
/** A trace path without the runner's absolute directory: relative to the working directory when inside it, else the file name. */
export declare function shortEvidencePath(path: string, cwd?: string): string;
export default class OkproofPlaywrightReporter {
    private readonly options;
    /** Latest result per test; a pass after a retry is recorded as flaky. */
    private readonly results;
    /** True for a --shard run: this process saw only some of the tests. */
    private sharded;
    constructor(options?: FinalizeOptions);
    onBegin(config?: {
        shard?: unknown;
    }): void;
    onTestEnd(test: PwTestCase, result: PwTestResult): void;
    onEnd(): Promise<void>;
    printsToStdio(): boolean;
}
export {};
