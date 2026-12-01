/** Reads `path` as UTF-8. Throws a plain-language error when it is larger than `max` bytes. */
export declare function readResultsFile(path: string, max?: number): Promise<string>;
