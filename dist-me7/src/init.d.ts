import { type ActionRef } from './release-info.js';
export declare const AGENT_MARKER = "<!-- okproof -->";
/**
 * The section appended to AGENTS.md / CLAUDE.md. Also shown in the README. It names this exact
 * version (npx okproof@x.y.z), so an agent never runs whatever the registry serves that day.
 */
export declare function agentSnippet(version?: string): string;
export declare const AGENT_SNIPPET: string;
export declare const RUNNERS: readonly ['playwright', 'junit', 'ctrf', 'vitest', 'jest', 'pytest'];
export type Runner = (typeof RUNNERS)[number];
export interface InitOptions {
    cwd: string;
    issue?: string;
    title?: string;
    runner?: Runner;
    agents?: boolean;
    workflow?: boolean;
    /** With workflow: write the split-trust pair (okproof-tests.yml and okproof-gate.yml) instead of one okproof.yml. */
    split?: boolean;
    /** Write Claude Code hooks (.claude/settings.json and .claude/hooks/*.mjs). */
    hooks?: boolean;
    /** Apply changes to an existing .claude/settings.json (init never prompts; without this it only shows them). */
    yes?: boolean;
}
export interface InitResult {
    created: string[];
    updated: string[];
    skipped: string[];
    lines: string[];
}
export declare const HOOK_SETTINGS = ".claude/settings.json";
export declare const HOOK_STOP_SCRIPT = ".claude/hooks/okproof-stop.mjs";
export declare const HOOK_PROTECT_SCRIPT = ".claude/hooks/okproof-protect.mjs";
/** The exact `name:` of the split tests workflow; the gate workflow's workflow_run trigger names it. */
export declare const SPLIT_TESTS_NAME = "okproof tests";
export declare const SPLIT_TESTS_FILE = ".github/workflows/okproof-tests.yml";
export declare const SPLIT_GATE_FILE = ".github/workflows/okproof-gate.yml";
export declare function exampleProof(issue?: string, title?: string): {
    name: string;
    content: string;
};
/**
 * How a test claims a criterion, written the way this runner puts it in its report.
 * `snippet` is copy-paste source; `reportedName` is the test name the runner writes
 * into JUnit/CTRF (what okproof matches the tag against).
 */
export declare function tagExample(runner: Runner, id: string): {
    snippet: string;
    reportedName: string;
};
export declare function workflowFor(runner: Runner, ref?: ActionRef): string;
/**
 * The split-trust pair for `okproof init --workflow --split`. The tests workflow runs the pull request's own code with a
 * read-only token and no secrets; the gate workflow holds the write token but never runs that code: it reads the results
 * file as data and runs the pinned, published okproof. See docs/fork-pull-requests.md.
 */
export declare function workflowsFor(opts: {
    runner: Runner;
    ref?: ActionRef;
}): {
    tests: string;
    gate: string;
};
export declare function runInit(opts: InitOptions): Promise<InitResult>;
