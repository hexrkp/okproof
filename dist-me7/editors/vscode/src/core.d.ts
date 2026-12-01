export interface CriterionLoc {
    /** "142.1" or "142.login". */
    id: string;
    issue: string;
    /** 0-based line of the "- [ ]" item in the proof file. */
    line: number;
    text: string;
}
export interface TagHit {
    id: string;
    /** Optional 4-hex text hash: [okproof:142.3#a1b2]. */
    hash?: string;
    line: number;
    start: number;
    end: number;
}
export interface Problem {
    line: number;
    start: number;
    end: number;
    severity: 'error' | 'warning';
    message: string;
    code: 'malformed-tag' | 'unknown-id' | 'text-changed';
}
/** First 4 hex of sha256 of the criterion text, whitespace collapsed and lower-cased. */
export declare function criterionHash(text: string): string;
/** Well-formed tags, in file order. */
export declare function findTags(source: string): TagHit[];
/** The tag under a cursor position, if any. */
export declare function tagAt(source: string, line: number, character: number): TagHit | undefined;
/** Criteria of one proof file, tolerant: a line that cannot be parsed is skipped, never thrown on. */
export declare function parseCriteria(source: string): CriterionLoc[];
/** id -> criterion, across all proof files (the first definition wins). */
export declare function indexCriteria(proofs: {
    file: string;
    source: string;
}[]): Map<string, CriterionLoc & {
    file: string;
}>;
/** Problems with the okproof tags of one source file. */
export declare function diagnose(source: string, index: Map<string, CriterionLoc>): Problem[];
export interface LedgerLike {
    entries?: {
        id: string;
        verdict?: string;
        tests?: {
            title: string;
            status: string;
        }[];
    }[];
}
export interface Claims {
    tests: number;
    passed: number;
    verdict: string;
}
/** A ledger verdict that is safe to place in a CodeLens title. */
export declare function safeVerdict(v: unknown): string;
/**
 * Criterion id -> how many tests claim it, from `.okproof/ledger-*.json` contents. The input comes from a
 * file in the workspace (possibly a cloned repo), so every shape is checked and invalid pieces are skipped.
 */
export declare function claimCounts(ledgers: unknown[]): Map<string, Claims>;
/** The CodeLens text for a criterion line. */
export declare function lensTitle(c: Claims | undefined): string;
