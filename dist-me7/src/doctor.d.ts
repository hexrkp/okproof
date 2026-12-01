export type Level = 'pass' | 'warn' | 'fail';
export interface DoctorCheck {
    level: Level;
    /** Short stable id such as "codeowners". */
    id: string;
    message: string;
}
export interface DoctorOptions {
    /** Repository root. Default ".". */
    cwd?: string;
    /** Proof folder, relative to cwd. Default ".okproof". */
    dir?: string;
    /** owner/name. Without it the GitHub checks are skipped with a warning. */
    repo?: string;
    /** Read-only token (optional; public data needs none, branch protection needs admin read). */
    token?: string;
    /** Required status check name. Default: any check whose name contains "okproof" or "prove". */
    check?: string;
    apiUrl?: string;
    fetchImpl?: typeof fetch;
}
export interface DoctorResult {
    checks: DoctorCheck[];
    /** False when any check failed. */
    ok: boolean;
    lines: string[];
}
/** Does a CODEOWNERS / .gitignore pattern match `path` (relative, "/" separated)? */
export declare function patternMatches(pattern: string, path: string): boolean;
interface Rule {
    pattern: string;
    owners: string[];
}
/** Owners of `path` under CODEOWNERS rules: the last matching rule wins. undefined when no rule matches. */
export declare function ownersOf(rules: Rule[], path: string): string[] | undefined;
/** Is `path` ignored under .gitignore text (last match wins, "!" negates)? */
export declare function isIgnored(gitignore: string, path: string): boolean;
/** owner/name: two segments of word characters, dots and dashes; neither is "." or starts with ".." (no path traversal into the API path). */
export declare function isRepoName(s: string): boolean;
/** Parses owner/name out of a git remote URL without keeping credentials. */
export declare function repoFromRemote(url: string): string | undefined;
export declare function runDoctor(options?: DoctorOptions): Promise<DoctorResult>;
export {};
