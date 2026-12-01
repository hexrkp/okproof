// On-disk results of the two zero-token proof techniques, and how the gate and
// the ledger read them. No git and no child processes here: differential.ts and
// revert.ts write these files, this module only reads and judges them.
//
//   .okproof/diff-<issue>.json    okproof diff          (differential proof)
//   .okproof/revert-<issue>.json  okproof revert-check  (revert check)
import { join } from 'node:path';
import { readJsonFileSafe } from './proof.js';
import { criteriaHash } from './verify/ledger.js';
import { mutateFindings } from './mutate-findings.js';
/** A criterion line carrying this marker was already true before the PR. */
export const PRE_MARKER = '{pre}';
export const hasPreMarker = (text) => text.includes(PRE_MARKER);
/**
 * A criterion is "already true before this change" when its proof line has the `pre` token in the
 * leading block (`{#id E3 pre}`, parsed into `criterion.pre`), or, for older proof files, a bare
 * `{pre}` marker anywhere in its text.
 */
export const isPre = (c) => c.pre === true || hasPreMarker(c.text);
async function readJson(dir, name) {
    let source;
    try {
        const r = await readJsonFileSafe(join(dir, name));
        if ('skipped' in r)
            return { problem: `${name} was not read, it ${r.skipped}. Delete it or re-run the command that wrote it.` };
        source = r.text;
    }
    catch {
        return {};
    }
    try {
        return { value: JSON.parse(source) };
    }
    catch {
        return { problem: `${name} is not valid JSON. Delete it or re-run the command that wrote it.` };
    }
}
const isRecord = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
/** Everything the gate must object to in this proof file's diff and revert results. */
export async function techniqueFindings(dir, proof, allow = {}) {
    const out = [];
    const hash = criteriaHash(proof);
    const text = new Map(proof.criteria.map((c) => [c.id, c.text]));
    const pre = new Set(proof.criteria.filter(isPre).map((c) => c.id));
    const diff = await readJson(dir, `diff-${proof.issue}.json`);
    if (diff.problem)
        out.push({ message: `#${proof.issue}: ${diff.problem}` });
    else if (isRecord(diff.value)) {
        if (diff.value.criteriaHash !== hash) {
            out.push({ message: `#${proof.issue}: differential results are stale (diff-${proof.issue}.json was written for different criteria). Re-run okproof diff or delete the file.` });
        }
        else if (Array.isArray(diff.value.criteria)) {
            for (const c of diff.value.criteria) {
                const label = text.get(c.id);
                if (label === undefined)
                    continue;
                if (c.status === 'regressed') {
                    out.push({ id: c.id, message: `#${proof.issue} criterion ${c.id} REGRESSED: its tests passed on the base commit and fail on HEAD. ${label}` });
                }
                else if (c.status === 'not-differential' && !(c.allowed === true || allow.allowPreexisting === true || pre.has(c.id))) {
                    out.push({
                        id: c.id,
                        message: `#${proof.issue} criterion ${c.id} is NOT DIFFERENTIAL: its tests pass on the base commit too, so they do not prove this change. Add a test that fails without the change, mark the criterion pre (for example {#${c.id} pre}) if it was already true before this PR, or pass --allow-preexisting. ${label}`,
                    });
                }
            }
        }
    }
    const rev = await readJson(dir, `revert-${proof.issue}.json`);
    if (rev.problem)
        out.push({ message: `#${proof.issue}: ${rev.problem}` });
    else if (isRecord(rev.value)) {
        if (rev.value.criteriaHash !== hash) {
            out.push({ message: `#${proof.issue}: revert-check results are stale (revert-${proof.issue}.json was written for different criteria). Re-run okproof revert-check or delete the file.` });
        }
        else if (Array.isArray(rev.value.criteria)) {
            for (const c of rev.value.criteria) {
                const label = text.get(c.id);
                if (label === undefined)
                    continue;
                if (c.status === 'uncovered' && !(c.allowed === true || allow.allowUncovered === true)) {
                    out.push({
                        id: c.id,
                        message: `#${proof.issue} criterion ${c.id} is UNCOVERED: its tests stay green when every changed source file is reverted, so they do not exercise this change. Pass --allow-uncovered only if that is expected. ${label}`,
                    });
                }
            }
        }
    }
    out.push(...(await mutateFindings(dir, proof, allow.allowSurvivors === true)));
    return out;
}
/** Marks every criterion the diff or revert results object to as failed in the ledger. */
export async function applyTechniques(ledger, dir, proof) {
    for (const f of await techniqueFindings(dir, proof)) {
        if (f.id === undefined)
            continue;
        const entry = ledger.entries.find((e) => e.id === f.id);
        if (!entry || entry.verdict === 'failed')
            continue;
        entry.verdict = 'failed';
        entry.tests.push({ title: `proof technique [okproof:${entry.id}]`, status: 'failed', evidence: f.message.replace(/\s+/g, ' ').slice(0, 300) });
    }
    ledger.proven = ledger.entries.every((e) => e.verdict === 'met');
    return ledger;
}
