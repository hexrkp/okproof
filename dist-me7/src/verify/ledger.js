// Feeds verifier results into the ledger. A confirmed refutation fails the
// criterion no matter what the tests said.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { REFUTE_SEVERITY } from './detectors.js';
import { oneLine } from './safety.js';
/** Hash of a proof file's criteria (id and text), so verifier results can be tied to them. */
export function criteriaHash(proof) {
    return createHash('sha256').update(JSON.stringify(proof.criteria.map((c) => [c.id, c.text]))).digest('hex');
}
export async function readVerifyFile(dir, issue) {
    let source;
    try {
        source = await readFile(join(dir, `verify-${issue}.json`), 'utf8');
    }
    catch {
        return undefined;
    }
    try {
        return JSON.parse(source);
    }
    catch {
        throw new Error(`${join(dir, `verify-${issue}.json`)} is not valid JSON. Delete it or rerun okproof verify.`);
    }
}
const MAX_TITLE = 300;
export function applyVerifyFile(ledger, file) {
    for (const result of file.results) {
        if (result.verdict !== 'refuted')
            continue;
        const entry = ledger.entries.find((e) => e.id === result.criterionId);
        if (!entry)
            continue;
        const finding = result.findings.find((f) => f.confirmed && f.severity >= REFUTE_SEVERITY);
        // Finding titles come from the page under test (console messages, element names) or from the model: keep them to one
        // short line here. Markdown, mentions and links are neutralised once, where the ledger is rendered (renderLedgerMarkdown
        // and the HTML report), so the text is not escaped twice.
        const title = oneLine(finding?.title ?? 'confirmed bug', MAX_TITLE);
        const repro = oneLine(result.repro ?? `.okproof/repro/${result.criterionId}.json`, MAX_TITLE);
        entry.verdict = 'failed';
        entry.level = 0; // a confirmed refutation contradicts the criterion
        entry.tests.push({ title: `verifier [okproof:${entry.id}]`, status: 'failed', evidence: `refuted by verifier: ${title} (repro: ${repro})` });
    }
    ledger.proven = ledger.entries.every((e) => e.verdict === 'met');
    return ledger;
}
