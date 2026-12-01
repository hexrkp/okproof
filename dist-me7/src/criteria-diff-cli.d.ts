export declare const CRITERIA_DIFF_JSON_VERSION = 1;
/** Exit 0: no weakening (or allowed). 1: a criterion was weakened. 2: bad usage or no git. */
export declare function runCriteriaDiff(list: string[], minLevel?: number, cwd?: string): Promise<number>;
