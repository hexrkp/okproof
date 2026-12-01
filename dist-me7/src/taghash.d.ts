import { type ProofFile } from './proof.js';
import type { Ledger } from './ledger.js';
export interface TagRef {
    id: string;
    /** Present only on a hashed tag. */
    hash?: string;
}
/** Tags a test title carries, with their hash when they have one. */
export declare function claimedTags(title: string): TagRef[];
/** First 4 hex of sha256 of the whitespace-normalised, lower-cased criterion text. */
export declare function criterionTextHash(text: string): string;
export declare function formatTag(id: string, text: string): string;
export declare function staleTagMessage(id: string, title: string, had: string, now: string): string;
/** Gate problems: tagged tests in the ledger whose hash no longer matches their criterion. */
export declare function staleTagProblems(proof: ProofFile, ledger: Ledger): string[];
export interface StaleTag {
    file: string;
    line: number;
    id: string;
    had: string;
    now: string;
}
/** Lint: tags in source files (already scanned) whose hash no longer matches the criterion text. */
export declare function staleSourceTags(pending: {
    file: string;
    tags: {
        id: string;
        hash?: string;
        line: number;
    }[];
}[], textOf: Map<string, string>): StaleTag[];
/** `okproof tag-hash <id> [dir]`: prints the hash and the ready-to-paste tag. Returns the exit code. */
export declare function runTagHash(list: string[]): Promise<number>;
