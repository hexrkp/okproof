import type { TestOutcome } from './ledger.js';
/** Largest results document accepted (characters for a string, bytes for a file). */
export declare const MAX_RESULTS_BYTES: number;
/** Decodes the five predefined entities and numeric references in one pass. Anything else stays as written. */
export declare function decodeEntities(s: string): string;
export interface Tag {
    /** Local name, lowercased (namespace prefix removed). */
    name: string;
    attrs: Record<string, string>;
    closing: boolean;
    selfClosing: boolean;
}
/**
 * Reads the tag that starts at `xml[i] === "<"`. Returns the tag and the index
 * after it, or undefined when the text there is not a well-formed tag (the
 * caller then treats the "<" as text).
 */
export declare function readTag(xml: string, i: number): {
    tag: Tag;
    next: number;
} | undefined;
/** Index after a DOCTYPE or other "<!..." declaration, honouring quotes and an internal [subset]. */
export declare function skipDeclaration(xml: string, i: number): number;
export declare function parseJUnit(xml: string): TestOutcome[];
