/** Anything that counts as an assertion. Applied to code with strings and comments blanked out. */
export declare const ASSERTION: RegExp;
/** Objects that exist in every test and say nothing about the app: asserting they are defined proves nothing. */
export declare const FIXTURE_NAMES: Set<string>;
export type WeakDetail = 'expect.assertions(0)' | 'only in dead code' | 'only in a function the test never calls' | 'only inside try/catch that swallows the failure' | 'only constant or fixture comparisons';
/** Text made only of numbers, arithmetic and literal keywords, with at least one number or keyword. */
export declare function isConstantExpr(text: string): boolean;
export interface Judgement {
    weak: boolean;
    trivial: boolean;
    /** Why a test with assertions is weak anyway. */
    detail?: WeakDetail;
}
/** Weak when nothing asserts, or when every assertion is trivial, can never run, or cannot fail. */
export declare function judge(code: string, python?: boolean): Judgement;
