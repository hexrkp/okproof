export interface ParsedArgs {
    positional: string[];
    values: Map<string, string>;
    switches: Set<string>;
}
/** `valued` flags take one value (--flag v or --flag=v); `bool` flags take none. Anything else starting with "--" throws. */
export declare function parseArgs(list: string[], spec: {
    valued: string[];
    bool: string[];
}): ParsedArgs;
