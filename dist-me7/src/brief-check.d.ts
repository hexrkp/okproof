export interface BriefRule {
    text: string;
    /** Nearest heading above it. */
    section: string;
    line: number;
    /** "must", "never", "always", "shall", "cannot" or "may not". */
    modal: string;
    negated: boolean;
}
export interface BriefSentence {
    text: string;
    line: number;
}
export interface BriefCheckCriterion {
    id: string;
    text: string;
    issue: string;
}
export interface Contradiction {
    rule: BriefRule;
    criterion: BriefCheckCriterion;
    kind: 'polarity' | 'number';
    detail: string;
}
export interface BriefCheckResult {
    rules: number;
    criteria: number;
    uncovered: BriefRule[];
    contradictions: Contradiction[];
    ungrounded: BriefCheckCriterion[];
}
/** True when the text says no / not / never / n't. */
export declare function isNegated(text: string): boolean;
/** Rules ("must/never/always/shall" sentences) and every other sentence of a brief, with headings as context. */
export declare function parseBrief(markdown: string): {
    rules: BriefRule[];
    sentences: BriefSentence[];
};
interface Quantity {
    value: number;
    unit: string;
}
/** "5 attempts", "30 minutes", "10MB", "15%": a number and the word (or %) right after it. Linear scan. */
export declare function quantities(text: string): Quantity[];
export declare function checkBrief(brief: {
    rules: BriefRule[];
    sentences: BriefSentence[];
}, criteria: BriefCheckCriterion[]): BriefCheckResult;
export declare function readCriteria(dir: string): Promise<BriefCheckCriterion[]>;
export declare function renderBriefCheck(r: BriefCheckResult, strict: boolean): string[];
/** Exit code: 1 on a contradiction (or, with strict, an uncovered rule), else 0. */
export declare const briefExit: (r: BriefCheckResult, strict: boolean) => number;
export {};
