export type Lang = 'js' | 'py';
export interface Mutant {
    /** Stable, human readable: "src/a.ts:12:cmp:1". */
    id: string;
    file: string;
    /** 1-based line in the file at HEAD. */
    line: number;
    /** cmp | bool | arith | return */
    op: string;
    original: string;
    mutated: string;
}
/** The language a file is mutated as, or undefined when it is not supported. */
export declare function langOf(path: string): Lang | undefined;
export declare const MAX_LINE = 400;
/** For each character: true when it is code, false inside a string or a comment. */
export declare function codeMask(line: string, lang: Lang): boolean[];
/** Whether the line is one we never mutate (comments, imports, decorators, directives). */
export declare function skipLine(line: string): boolean;
/** All single-change mutants of one line (no trailing newline), in left-to-right order, then the return mutants. */
export declare function mutateLine(line: string, lang: Lang): {
    op: string;
    text: string;
}[];
/** 1-based line numbers added or changed in the new file, from `git diff -U0` output. */
export declare function addedLineNumbers(diff: string): Set<number>;
/** Every mutant of the given lines of one file's text, in line order. */
export declare function mutantsFor(file: string, source: string, lines: Set<number>, lang: Lang): Mutant[];
/** The text of `source` with one mutant applied. */
export declare function applyMutant(source: string, m: Mutant): string;
/** At most `max` mutants, evenly spread over the list (deterministic). */
export declare function selectMutants<T>(all: T[], max: number): T[];
