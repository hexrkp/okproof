export declare const TAMPER_JSON_VERSION = 1;
/** Exit 0: nothing that fails (or allowed). 1: a test change a reviewer must look at. 2: bad usage or no git. */
export declare function runTamperCheck(list: string[], cwd?: string): number;
