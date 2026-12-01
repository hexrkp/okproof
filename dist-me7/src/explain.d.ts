import type { EvidenceLevel } from './evidence.js';
import { type LedgerEntry } from './ledger.js';
import { type Criterion, type ProofFile } from './proof.js';
import type { TagScope } from './tag-scope.js';
import { type LintRequest } from './trust.js';
export declare const EXPLAIN_JSON_VERSION = 1;
/** One sentence on why the entry has its verdict. Pure. */
export declare function whyVerdict(entry: LedgerEntry | undefined, criterion: Pick<Criterion, 'id'>): string;
export interface Explained {
    schemaVersion: number;
    command: 'explain';
    id: string;
    issue: string;
    text: string;
    /** Where the entry came from: a ledger rebuilt from --results, the committed ledger file, or nowhere. */
    source: 'results' | 'committed-ledger' | 'none';
    verdict: string;
    level?: number;
    required?: number;
    why: string;
    tests: {
        title: string;
        status: string;
        assertions?: number;
        evidence?: string;
        quarantined?: {
            owner: string;
            expires: string;
        };
    }[];
    gaps: string[];
}
export declare function explainEntry(proof: ProofFile, criterion: Criterion, entry: LedgerEntry | undefined, source: Explained['source']): Explained;
export declare function renderExplained(x: Explained): string[];
export interface ExplainOptions {
    format?: string;
    strictAssertions?: boolean;
    lint?: LintRequest;
    tagScope?: TagScope;
    allowQuarantined?: boolean;
    minLevel?: EvidenceLevel;
    json?: boolean;
}
/** What explaining one criterion produced: the lines to print, or the error to show. No console output. */
export type ExplainOutcome = {
    ok: true;
    lines: string[];
} | {
    ok: false;
    error: string;
};
export interface ExplainRequest {
    id: string;
    /** Proof folders to search, as paths readable from the working directory. */
    dirs: string[];
    /** Results files or globs; empty means read the committed ledger. */
    results: string[];
    json?: boolean;
    /** How to name the folders in the "no such criterion" error. Default: `dirs`. */
    shownDirs?: string[];
}
/** The engine behind `okproof explain` and the okproof_explain MCP tool. Never writes to the console. */
export declare function explainCriterion(req: ExplainRequest, opts?: ExplainOptions): Promise<ExplainOutcome>;
/** `okproof explain <id> [--dir d]... [--results r]... [--json]`. Returns the exit code. */
export declare function runExplain(list: string[], opts?: ExplainOptions): Promise<number>;
