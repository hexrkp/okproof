// The one place test outcomes are shaped before a ledger is built, shared by
// `okproof ingest` and `okproof gate --results` so both always see the same
// evidence: tag scope, lint findings, flaky quarantine.
import { lintOutcomes } from './lint.js';
import { applyQuarantine, quarantineLines, readQuarantine } from './quarantine.js';
import { applyTagScope } from './tag-scope.js';
export async function prepareOutcomes(raw, o) {
    let outcomes = applyTagScope(raw, o.tagScope ?? 'test');
    let lint;
    let lintOk = true;
    if (o.lint) {
        const l = await lintOutcomes(outcomes, { dir: '.', tests: o.lint.tests, proofDir: o.dir, strictRelevance: o.lint.strictRelevance, maxClaims: o.lint.maxClaims, tagScope: o.tagScope });
        outcomes = l.outcomes;
        lint = l.lint;
        lintOk = l.ok;
        for (const line of l.lines)
            o.report?.(line);
    }
    // The expiry check always runs (so an expired entry is reported); the entries only apply with the flag.
    const state = await readQuarantine(o.dir, o.now);
    const applied = o.allowQuarantined === true ? applyQuarantine(outcomes, state) : { outcomes, honoured: [] };
    if (state.active.length + state.expired.length + state.problems.length > 0) {
        const lines = quarantineLines(state, applied.honoured);
        if (o.allowQuarantined !== true && state.active.length > 0)
            lines.push(`okproof: ${state.active.length} quarantine entr${state.active.length === 1 ? 'y is' : 'ies are'} active but --allow-quarantined is not set, so flaky tests still block.`);
        for (const line of lines)
            o.report?.(line);
    }
    return { outcomes: applied.outcomes, ...(lint ? { lint } : {}), lintOk };
}
