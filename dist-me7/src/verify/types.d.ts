import type { Action } from './actions.js';
import type { Finding } from './detectors.js';
export type CriterionVerdict = 'refuted' | 'held' | 'inconclusive';
/** A finding after replay: confirmed means it reproduced with no model involved. */
export interface ResultFinding extends Finding {
    confirmed: boolean;
}
export interface VerifyResult {
    criterionId: string;
    criterion: string;
    verdict: CriterionVerdict;
    /** How the agent run ended: concluded, max-steps, budget, refusal, ... */
    outcome: string;
    summary?: string;
    error?: string;
    findings: ResultFinding[];
    actions: Action[];
    /** Screenshots of confirmed failures, relative to the working directory. */
    screenshots: string[];
    /** Path of the saved repro script, written when something was confirmed. */
    repro?: string;
    steps: number;
    usage: {
        input: number;
        output: number;
    };
    /** input + output tokens this criterion used. */
    tokens?: number;
    /** The token limit it was held to (0: none). */
    budgetTokens?: number;
    /** Assertions that passed live during the run; a 'held' verdict needs at least one. */
    assertionsPassed?: number;
    /** Short descriptions of up to ten of those assertions, so a reviewer can see what backed a 'held' verdict. */
    backedBy?: string[];
    /** Probes that matched this criterion's wording (set when probes ran). */
    probes?: string[];
}
export interface VerifyFile {
    issue: string;
    title: string;
    baseUrl: string;
    /** Hash of the proof file's criteria (id and text) when this was written. */
    criteriaHash?: string;
    /** The CI run that wrote this file; the gate ignores a file not produced by its own job (see docs/adversarial-evidence.md). */
    produced?: {
        runId: string;
        runAttempt: string;
        repository: string;
        sha: string;
    };
    results: VerifyResult[];
}
/** `.okproof/repro/<criterionId>.json`: a model-free regression script. */
export interface ReproFile {
    version: 1;
    criterionId: string;
    baseUrl: string;
    checkLinks?: boolean;
    actions: Action[];
    /** Assertions (by action index) that fail when the bug is present. */
    violations: {
        title: string;
        expected: string;
        actual: string;
        assertIndex: number;
    }[];
    /** Detector findings that reappear when the bug is present. */
    detectors: {
        kind: string;
        title: string;
    }[];
    /** Variants of the failing actions (see variants.ts): which also fail, which pass. */
    variants?: {
        name: string;
        result: 'fails' | 'passes' | 'not-comparable' | 'error';
        note?: string;
    }[];
}
