// --tag-scope suite: tags written in a JUnit classname or suite name (or a CTRF
// suite) also count for the tests inside it. Off by default, because a runner
// reports leaf test titles and a tag on a describe block normally claims nothing.
// The tags are appended to each test's title, so everything downstream (ledger,
// lint matching, gate) keeps reading tags from one place: the title.
import { claimedCriteria } from './proof.js';
import type { TestOutcome } from './ledger.js';

export type TagScope = 'test' | 'suite';

/** Parses a --tag-scope value. Throws a message that lists the choices. */
export function parseTagScope(value: string | undefined): TagScope {
  if (value === undefined || value === '' || value === 'test') return 'test';
  if (value === 'suite') return 'suite';
  throw new Error(`--tag-scope must be "test" (default) or "suite", got "${value}".`);
}

/** Returns outcomes whose title also carries the tags found in classname and suite. Pure: the input is not changed. */
export function applyTagScope(outcomes: TestOutcome[], scope: TagScope): TestOutcome[] {
  if (scope !== 'suite') return outcomes;
  return outcomes.map((o) => {
    const outer = claimedCriteria(`${o.classname ?? ''} ${o.suite ?? ''}`);
    if (outer.length === 0) return o;
    const own = new Set(claimedCriteria(o.title));
    const extra = [...new Set(outer)].filter((id) => !own.has(id));
    return extra.length === 0 ? o : { ...o, title: `${o.title} ${extra.map((id) => `[okproof:${id}]`).join(' ')}` };
  });
}
