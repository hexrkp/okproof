/** Removes every `--name value` / `--name=value` from `list`. Returns the values (in order) and the rest. Throws when a value is missing. */
export declare function takeValues(list: string[], name: string): {
    values: string[];
    rest: string[];
};
/** Removes a bare switch. */
export declare function takeSwitch(list: string[], name: string): {
    on: boolean;
    rest: string[];
};
/** `--dir` values (each may hold several folders, one per line), or the positional folder, or the default. Distinct, in order. */
export declare function proofDirs(dirFlags: string[], positional: string | undefined, fallback?: string): string[];
