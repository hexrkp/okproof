import { AnthropicModel, MISSING_KEY_MESSAGE } from './model.js';
import { readFile } from 'node:fs/promises';
import { variantSummary } from './variants.js';
import { savingsLine, verifyWithProbes } from './probe-run.js';
async function readVariants(path) {
    try {
        return JSON.parse(await readFile(path, 'utf8')).variants;
    }
    catch {
        return undefined;
    }
}
/** Exit codes: 1 a criterion was refuted, 2 a criterion needed a model and none was available, else 0. */
export async function runProbesCli(o) {
    const out = o.log ?? ((l) => console.log(l));
    const makeModel = o.makeModel ?? (() => new AnthropicModel({ model: o.model, effort: o.effort }));
    const { runs, stats, modelError } = await verifyWithProbes({
        mode: o.mode,
        dir: o.dir,
        issue: o.issue,
        baseUrl: o.url,
        chrome: process.env.OKPROOF_CHROME,
        waitUntil: o.waitUntil,
        maxSteps: o.maxSteps,
        strictDetectors: o.strictDetectors,
        variants: o.variants,
        sequences: o.sequences,
        budgetTokens: o.budgetTokens,
        checkLinks: o.checkLinks,
        confirm: o.confirm,
        concurrency: o.concurrency,
        ...o.auth,
        authB: o.authB,
        timeoutSeconds: o.timeoutSeconds,
        ...(o.mode === 'first' ? { model: makeModel } : {}),
        log: out,
    });
    let refuted = false;
    for (const run of runs) {
        for (const r of run.results) {
            out(`${r.criterionId}: ${r.verdict}${r.repro ? ` (repro: ${r.repro})` : ''}${r.outcome === 'probes' ? ' [probes, 0 tokens]' : ''}`);
            for (const x of r.findings)
                out(`  ${x.confirmed ? 'confirmed' : 'unconfirmed'} [${x.severity}] ${x.title}`);
            if (r.repro && o.variants) {
                const saved = await readVariants(r.repro);
                if (saved)
                    out(`  ${variantSummary(saved)}`);
            }
            if (r.verdict === 'inconclusive' && r.summary)
                out(`  ${r.summary}`);
            refuted ||= r.verdict === 'refuted';
        }
    }
    out(savingsLine(stats, o.mode));
    if (refuted)
        return 1;
    if (modelError) {
        console.error(modelError === MISSING_KEY_MESSAGE ? `${modelError}\nTo re-run saved repro scripts without a model, add --replay-only. To run only the probes, with no model, add --probes-only.` : modelError);
        return 2;
    }
    return 0;
}
