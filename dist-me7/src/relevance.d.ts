/** Split identifiers and prose into lowercase words: camelCase, snake_case, kebab-case, acronyms (HTMLParser -> html, parser). Digits and punctuation separate. */
export declare function splitWords(text: string, out?: string[], limit?: number): string[];
/** Plausible stems of a word: itself plus simple strips of s / es / ed / ing. Both sides of a comparison use the same function. */
export declare function forms(w: string): string[];
/** Meaningful words of a criterion: lowercase, stopwords and words shorter than 3 characters dropped, de-duplicated, in order. */
export declare function criterionKeywords(text: string): string[];
/** Every word (and its stems) in a test body: identifiers from the code, plus string literals. */
export declare function bodyWords(code: string, literals: string[]): Set<string>;
/** Keywords of the criterion that the test body never mentions (all of them when the test is unrelated). */
export declare function missingKeywords(keys: string[], words: Set<string>): string[];
/** The longest few keywords, as the "never mentions" hint. */
export declare function topWords(keys: string[], count?: number): string[];
/** Remove "[okproof:<id>]" markers and tidy whitespace. Plain string scan. */
export declare function stripTags(s: string): string;
/** Replace trivial assertions with a space. Returns the input unchanged when none are present. */
export declare function removeTrivial(code: string): string;
