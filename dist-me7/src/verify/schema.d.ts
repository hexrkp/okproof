import type { ReproFile } from './types.js';
export declare const MAX_REPRO_ACTIONS = 500;
export declare const MAX_REPRO_ENTRIES = 500;
/**
 * Validates a parsed repro file and returns it typed. Throws an Error that names `file` and the first problem,
 * never repeating long input back. Actions must be in the closed vocabulary, at most MAX_REPRO_ACTIONS of them.
 */
export declare function validateRepro(value: unknown, file?: string): ReproFile;
/** Parses repro file text and validates it. A JSON syntax error never quotes the text. */
export declare function parseRepro(text: string, file: string): ReproFile;
