// okproof explain <id>: which tests claim a criterion, what each one did, and why
// the criterion is in the state it is in.
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { proofDirs, takeValues } from './args.js';
import { formatLevel } from './evidence.js';
import { parseLedgerText, verdictLabel } from './ledger.js';
import { parseProof, readJsonFileSafe, readProofFileSafe } from './proof.js';
import { ledgersFromResults } from './trust.js';
export const EXPLAIN_JSON_VERSION = 1;
/** One sentence on why the entry has its verdict. Pure. */
export function whyVerdict(entry, criterion) {
    if (!entry)
        return 'no ledger entry: ingest test results first (okproof ingest, or pass --results).';
    const notPassed = entry.tests.filter((t) => t.status !== 'passed');
    switch (entry.verdict) {
        case 'met':
            return `${entry.tests.length} claiming test${entry.tests.length === 1 ? '' : 's'} passed cleanly and at least one made a real assertion.${entry.quarantined?.length ? ` ${entry.quarantined.length} quarantined flaky test${entry.quarantined.length === 1 ? ' is' : 's are'} set aside and not counted.` : ''}`;
        case 'failed':
            return notPassed.length > 0
                ? `${notPassed.length} of ${entry.tests.length} claiming test${entry.tests.length === 1 ? '' : 's'} did not pass (${notPassed.map((t) => `${t.status}: ${t.title}`).join('; ')}). Every claiming test must pass.`
                : 'a verifier refutation (confirmed by replay) fails this criterion even though its tests passed.';
        case 'flaky':
            return `its tests passed only after a retry (${notPassed.map((t) => t.title).join('; ')}). A flaky pass is not proof: fix the test, or quarantine it with an owner and an expiry and gate with --allow-quarantined.`;
        case 'unproven':
            return `the claiming tests passed but none asserted anything (${(entry.weak ?? entry.tests.map((t) => t.title)).join('; ')}). Silence is not proof: add a real assertion.`;
        case 'untested':
            return `no test title carries [okproof:${criterion.id}]. Tag a test, or run okproof suggest to find candidates.`;
        case 'insufficient':
            return `the tests would make it met, but the evidence is E${entry.level ?? 0} and the criterion requires E${entry.required ?? 0}. ${entry.gaps?.[0] ?? ''}`.trim();
        case 'wrong-build':
        case 'partial':
            return entry.reason ?? String(entry.verdict);
        default: {
            const unknownVerdict = entry.verdict;
            return String(unknownVerdict);
        }
    }
}
export function explainEntry(proof, criterion, entry, source) {
    return {
        schemaVersion: EXPLAIN_JSON_VERSION,
        command: 'explain',
        id: criterion.id,
        issue: proof.issue,
        text: criterion.text,
        source,
        verdict: entry ? entry.verdict : 'unknown',
        ...(entry?.level !== undefined ? { level: entry.level } : {}),
        ...(entry?.required !== undefined ? { required: entry.required } : {}),
        why: whyVerdict(entry, criterion),
        tests: (entry?.tests ?? []).map((t) => ({ title: t.title, status: t.status, ...(t.assertions !== undefined ? { assertions: t.assertions } : {}), ...(t.evidence ? { evidence: t.evidence } : {}), ...(t.quarantined ? { quarantined: t.quarantined } : {}) })),
        gaps: entry?.gaps ?? [],
    };
}
export function renderExplained(x) {
    const lines = [`${x.id}  ${x.text}`];
    const level = x.level !== undefined && x.required !== undefined ? `   evidence ${formatLevel(x.level, x.required)}` : '';
    lines.push(`verdict: ${x.verdict === 'unknown' ? 'unknown' : verdictLabel(x.verdict)}${level}   (from ${x.source === 'results' ? 'the results you passed' : x.source === 'committed-ledger' ? 'the committed ledger file, which may be stale or hand-written' : 'no ledger'})`);
    lines.push(`why: ${x.why}`);
    lines.push(`claiming tests: ${x.tests.length}`);
    for (const t of x.tests)
        lines.push(`  ${t.status.padEnd(8)} ${t.title}${t.assertions !== undefined ? `  [${t.assertions} assertion${t.assertions === 1 ? '' : 's'}]` : '  [assertions unknown]'}${t.quarantined ? `  [quarantined: owner ${t.quarantined.owner}, expires ${t.quarantined.expires}]` : ''}${t.evidence ? `  (${t.evidence})` : ''}`);
    if (x.gaps.length > 0)
        lines.push('to reach a higher evidence level:', ...x.gaps.map((g) => `  - ${g}`));
    return lines;
}
/** The engine behind `okproof explain` and the okproof_explain MCP tool. Never writes to the console. */
export async function explainCriterion(req, opts = {}) {
    const { id, dirs, results } = req;
    for (const dir of dirs) {
        let names = [];
        try {
            names = (await readdir(dir)).filter((n) => n.endsWith('.md') && !n.startsWith('ledger-')).sort();
        }
        catch {
            continue;
        }
        for (const n of names) {
            let proof;
            try {
                const r = await readProofFileSafe(join(dir, n));
                if ('skipped' in r)
                    continue;
                proof = parseProof(r.text);
            }
            catch {
                continue;
            }
            const criterion = proof.criteria.find((c) => c.id === id);
            if (!criterion)
                continue;
            let entry;
            let source = 'none';
            if (results.length > 0) {
                const quiet = [];
                let ledgers;
                try {
                    ledgers = await ledgersFromResults(dir, results, { format: opts.format, strictAssertions: opts.strictAssertions, lint: opts.lint, minLevel: opts.minLevel, tagScope: opts.tagScope, allowQuarantined: opts.allowQuarantined, report: (l) => quiet.push(l) });
                }
                catch (e) {
                    return { ok: false, error: `Could not read test results: ${e.message}` };
                }
                entry = ledgers.find((l) => l.issue === proof.issue)?.entries.find((e) => e.id === id);
                source = 'results';
            }
            else {
                try {
                    const r = await readJsonFileSafe(join(dir, `ledger-${proof.issue}.json`));
                    if ('text' in r) {
                        // A committed ledger that fails validation is treated as no ledger here; okproof gate reports why.
                        const parsed = parseLedgerText(r.text);
                        entry = parsed.ok ? parsed.ledger.entries.find((e) => e.id === id) : undefined;
                        source = entry ? 'committed-ledger' : 'none';
                    }
                }
                catch {
                    /* no ledger yet */
                }
            }
            const x = explainEntry(proof, criterion, entry, source);
            return { ok: true, lines: req.json ? [JSON.stringify(x)] : renderExplained(x) };
        }
    }
    return { ok: false, error: `No criterion ${id} in ${(req.shownDirs ?? dirs).join(', ')}. okproof check lists the ids.` };
}
/** `okproof explain <id> [--dir d]... [--results r]... [--json]`. Returns the exit code. */
export async function runExplain(list, opts = {}) {
    let results;
    let dirs;
    let id;
    try {
        const r = takeValues(list, 'results');
        const d = takeValues(r.rest, 'dir');
        const rest = d.rest.filter((a) => a !== '--json');
        const unknown = rest.find((a) => a.startsWith('--'));
        if (unknown)
            throw new Error(`Unknown option ${unknown} for okproof explain.`);
        id = rest[0];
        results = r.values;
        dirs = proofDirs(d.values, rest[1]);
        if (id === undefined)
            throw new Error('Name the criterion: okproof explain <issue>.<n> (for example okproof explain 142.3).');
    }
    catch (e) {
        console.error(e.message);
        return 2;
    }
    const json = opts.json === true || list.includes('--json');
    const out = await explainCriterion({ id, dirs, results, json }, opts);
    if (!out.ok) {
        console.error(out.error);
        return 2;
    }
    for (const line of out.lines)
        console.log(line);
    return 0;
}
