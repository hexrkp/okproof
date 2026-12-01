// Runner-neutral core: turn test outcomes into ledgers, write them, and
// publish them. Every adapter (Playwright, JUnit, ...) ends here.
import { readFile, readdir } from 'node:fs/promises';
import { safeWriteFile } from './safe-write.js';
import { join } from 'node:path';
import { parseProof } from './proof.js';
import { buildLedger, renderLedgerMarkdown } from './ledger.js';
import { publishToGitHub } from './github.js';
import { evaluateGate } from './gate.js';
import { sha256Hex } from './trust.js';
import { runIdentity } from './run-identity.js';
import { applyVerifyFile, criteriaHash, readVerifyFile } from './verify/ledger.js';
import { applyTechniques } from './techniques.js';
import { assessEnvOnly } from './build-identity.js';
import { readAdversarialDetailed } from './evidence.js';
export async function finalize(outcomes, options = {}) {
    const dir = options.dir ?? '.okproof';
    let names;
    try {
        names = await readdir(dir);
    }
    catch (e) {
        if (e.code !== 'ENOENT')
            throw e;
        return { ledgers: [], lines: [`okproof: no proof folder at ${dir}, nothing to do`] };
    }
    const files = names.filter((f) => f.endsWith('.md') && !f.startsWith('ledger-') && (!options.issue || f === `${options.issue}.md`));
    const strict = options.strictAssertions ?? process.env.OKPROOF_STRICT_ASSERTIONS === '1';
    const run = options.run ?? assessEnvOnly();
    const ledgers = [];
    const lines = [];
    for (const f of files) {
        const proofText = await readFile(join(dir, f), 'utf8');
        let proof;
        try {
            proof = parseProof(proofText);
        }
        catch (e) {
            // One malformed proof file must not stop the ledgers for the others; the gate reports it by file.
            lines.push(`okproof: ${f} skipped: ${e.message}`);
            continue;
        }
        const { evidence: adversarial, ignored } = await readAdversarialDetailed(dir, proof);
        for (const note of ignored)
            lines.push(`okproof #${proof.issue}: ${note}`);
        const ci = { resultsBound: options.resultsSha256 !== undefined, proofMatchesBase: options.proofMatchesBase === true };
        let ledger = { ...buildLedger(proof, outcomes, { strictAssertions: strict, minLevel: options.minLevel, adversarial, ci, run }), ...(options.resultsSha256 ? { results_sha256: options.resultsSha256 } : {}), proof_sha256: sha256Hex(proofText), run: runIdentity(), ...(options.ledgerExtra ?? {}) };
        // A criterion the verifier refuted (and replay confirmed) fails regardless of tests.
        const verified = await readVerifyFile(dir, ledger.issue);
        if (verified && verified.criteriaHash === criteriaHash(proof))
            ledger = applyVerifyFile(ledger, verified);
        else if (verified)
            lines.push(`okproof #${ledger.issue}: verifier results are stale; re-run okproof verify or delete verify-${ledger.issue}.json (okproof gate will fail until then)`);
        ledger = await applyTechniques(ledger, dir, proof);
        ledgers.push(ledger);
        await safeWriteFile(join(dir, `ledger-${ledger.issue}.json`), JSON.stringify(ledger, null, 2));
        await safeWriteFile(join(dir, `ledger-${ledger.issue}.md`), renderLedgerMarkdown(ledger));
        const met = ledger.entries.filter((e) => e.verdict === 'met').length;
        const unproven = ledger.entries.filter((e) => e.verdict === 'unproven').length;
        const weakNote = unproven > 0 ? `, ${unproven} unproven (no assertions)` : '';
        const short = ledger.entries.filter((e) => e.verdict === 'insufficient').length;
        const levelNote = short > 0 ? `, ${short} below the required evidence level` : '';
        lines.push(`okproof #${ledger.issue}: ${met}/${ledger.entries.length} criteria met${weakNote}${levelNote}, ${ledger.proven ? 'proven' : 'not proven'}`);
    }
    if (options.github !== false && ledgers.length > 0) {
        const published = await publishToGitHub(ledgers, undefined, undefined, await evaluateGate(dir, { issue: options.issue, ledgers, minLevel: options.minLevel, checkNames: true, requireIssues: options.requireIssues }));
        if (published.comment !== 'skipped')
            lines.push(`okproof: pull request comment ${published.comment}`);
        else if (published.reason !== 'not running in GitHub Actions')
            lines.push(`okproof: no PR comment (${published.reason})`);
    }
    return { ledgers, lines };
}
