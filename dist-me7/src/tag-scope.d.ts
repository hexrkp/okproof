import type { TestOutcome } from './ledger.js';
export type TagScope = 'test' | 'suite';
/** Parses a --tag-scope value. Throws a message that lists the choices. */
export declare function parseTagScope(value: string | undefined): TagScope;
/** Returns outcomes whose title also carries the tags found in classname and suite. Pure: the input is not changed. */
export declare function applyTagScope(outcomes: TestOutcome[], scope: TagScope): TestOutcome[];
