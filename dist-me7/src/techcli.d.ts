/** okproof diff: returns the exit code (0 proven, 1 problems, 2 could not run). */
export declare function runDiffCommand(list: string[], format: string | undefined): Promise<number>;
/** okproof revert-check: returns the exit code (0 covered, 1 uncovered, 2 could not run). */
export declare function runRevertCommand(list: string[], format: string | undefined): Promise<number>;
