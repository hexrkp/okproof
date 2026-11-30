// The one place test outcomes are shaped before a ledger is built, shared by
// `okproof ingest` and `okproof gate --results` so both always see the same
// evidence: tag scope, lint findings, flaky quarantine.
import { lintOutcomes, type LintResult } from './lint.js';
import type { TestOutcome } from './ledger.js';
import { applyQuarantine, quarantineLines, readQuarantine } from './quarantine.js';
import { applyTagScope, type TagScope } from './tag-scope.js';
import type { LintRequest } from './trust.js';

export interface PrepareOptions {
  /** The proof folder: its quarantine.json applies, and lint reads its criteria. */
  dir: string;
  tagScope?: TagScope;
  lint?: LintRequest;
  /** Honour <dir>/quarantine.json for flaky tests. Default false. */
  allowQuarantined?: boolean;
  report?: (line: string) => void;
  now?: Date;
}

export interface Prepared {
  outcomes: TestOutcome[];
  /** The lint run, when lint was asked for. */
  lint?: LintResult;
  /** False when strict relevance lint found a possibly unrelated or over-claiming test. */
  lintOk: boolean;
}

export async function prepareOutcomes(raw: TestOutcome[], o: PrepareOptions): Promise<Prepared> {
  let outcomes = applyTagScope(raw, o.tagScope ?? 'test');
  let lint: LintResult | undefined;
  let lintOk = true;
  if (o.lint) {
    const l = await lintOutcomes(outcomes, { dir: '.', tests: o.lint.tests, proofDir: o.dir, strictRelevance: o.lint.strictRelevance, maxClaims: o.lint.maxClaims, tagScope: o.tagScope });
    outcomes = l.outcomes;
    lint = l.lint;
    lintOk = l.ok;
    for (const line of l.lines) o.report?.(line);
  }
  // The expiry check always runs (so an expired entry is reported); the entries only apply with the flag.
  const state = await readQuarantine(o.dir, o.now);
  const applied = o.allowQuarantined === true ? applyQuarantine(outcomes, state) : { outcomes, honoured: [] };
  if (state.active.length + state.expired.length + state.problems.length > 0) {
    const lines = quarantineLines(state, applied.honoured);
    if (o.allowQuarantined !== true && state.active.length > 0) lines.push(`okproof: ${state.active.length} quarantine entr${state.active.length === 1 ? 'y is' : 'ies are'} active but --allow-quarantined is not set, so flaky tests still block.`);
    for (const line of lines) o.report?.(line);
  }
  return { outcomes: applied.outcomes, ...(lint ? { lint } : {}), lintOk };
}
