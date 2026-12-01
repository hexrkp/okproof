import type { SpecCriterion } from './common.js';
export type { SpecCriterion } from './common.js';
/** The format names `--from` accepts. */
export declare const SPEC_FORMATS: string[];
/** The criteria of a spec in the given format. Throws a plain message for an unknown format, no criteria, or two criteria with one id. */
export declare function specCriteria(text: string, format: string): SpecCriterion[];
/** The criteria as checkbox lines `okproof sync` understands: `- [ ] {#<id>} <text>`. */
export declare function specCriteriaBody(text: string, format: string): string;
