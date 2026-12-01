// Proof-first release, item 5: okproof brief-check.
import { cleanEnv } from './helpers/clean-env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkBrief, isNegated, parseBrief, quantities } from '../src/brief-check.js';
const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
const BRIEF = `# Checkout

Customers pay by card. Payment is taken once the order is confirmed.

## Rules
- A customer must never be charged twice for one order.
- Accounts shall be locked after 5 failed login attempts.
- Sessions must expire after 30 minutes of inactivity.
- Invoices are always emailed to the billing contact.
- Prices are shown with VAT included.

\`\`\`
The system must never run code in a fence.
\`\`\`
`;
const crit = (id, text) => ({ id, text, issue: '1' });
test('brief parsing: rules by must/never/always/shall, headings as sections, code fences skipped', () => {
    const b = parseBrief(BRIEF);
    assert.equal(b.rules.length, 4);
    assert.deepEqual(b.rules.map((r) => r.modal), ['never', 'shall', 'must', 'always']);
    assert.deepEqual(b.rules.map((r) => r.negated), [true, false, false, false]);
    assert.equal(b.rules[0].section, 'Rules');
    assert.ok(!b.rules.some((r) => r.text.includes('fence')));
    assert.ok(b.sentences.some((s) => s.text.startsWith('Prices are shown')));
    assert.equal(parseBrief('Users must not share passwords. They may not reuse one.').rules.every((r) => r.negated), true);
});
test('negation and quantity helpers', () => {
    assert.equal(isNegated('Users are never charged twice'), true);
    assert.equal(isNegated("A user doesn't see the banner"), true);
    assert.equal(isNegated('A user sees the banner'), false);
    assert.deepEqual(quantities('Locked after 5 failed attempts within 15 minutes, max 10MB and 2.5% fee'), [
        { value: 5, unit: 'failed' },
        { value: 15, unit: 'minutes' },
        { value: 10, unit: 'mb' },
        { value: 2.5, unit: '%' },
    ]);
});
test('uncovered rules and ungrounded criteria', () => {
    const r = checkBrief(parseBrief(BRIEF), [
        crit('1.1', 'A customer is not charged twice when the pay button is double clicked'),
        crit('1.2', 'Accounts are locked after 5 failed login attempts'),
        crit('1.3', 'The footer shows the company logo in dark mode'),
    ]);
    assert.deepEqual(r.uncovered.map((u) => u.text.slice(0, 12)), ['Sessions mus', 'Invoices are']);
    assert.deepEqual(r.ungrounded.map((g) => g.id), ['1.3']);
    assert.deepEqual(r.contradictions, []);
});
test('contradiction: polarity ("never X" against "X")', () => {
    const r = checkBrief(parseBrief(BRIEF), [crit('1.1', 'A customer is charged twice for one order when they retry')]);
    assert.equal(r.contradictions.length, 1);
    assert.equal(r.contradictions[0].kind, 'polarity');
    assert.match(r.contradictions[0].detail, /must not happen/);
    const positive = checkBrief(parseBrief('- Invoices must always be emailed to the billing contact.'), [crit('1.1', 'Invoices are never emailed to the billing contact')]);
    assert.equal(positive.contradictions.length, 1);
    assert.match(positive.contradictions[0].detail, /brief requires this/);
});
test('contradiction: a different number for the same unit; the same number is fine', () => {
    const bad = checkBrief(parseBrief(BRIEF), [crit('1.2', 'Accounts are locked after 3 failed login attempts'), crit('1.3', 'Sessions expire after 60 minutes of inactivity')]);
    const kinds = bad.contradictions.map((c) => `${c.kind}:${c.criterion.id}`).sort();
    assert.deepEqual(kinds, ['number:1.2', 'number:1.3']);
    assert.match(bad.contradictions[0].detail, /5 failed.*3 failed|30 minutes.*60 minutes/);
    const ok = checkBrief(parseBrief(BRIEF), [crit('1.2', 'Accounts are locked after 5 failed login attempts'), crit('1.3', 'Sessions expire after 30 minutes of inactivity')]);
    assert.deepEqual(ok.contradictions, []);
});
test('unrelated criteria never contradict', () => {
    const r = checkBrief(parseBrief(BRIEF), [crit('1.1', 'The dashboard loads in 3 seconds'), crit('1.2', 'Profile photos are never cropped')]);
    assert.deepEqual(r.contradictions, []);
});
async function project(brief, criteria) {
    const root = await mkdtemp(join(tmpdir(), 'okproof-brief-'));
    await mkdir(join(root, '.okproof'));
    await writeFile(join(root, '.okproof', '1.md'), `## #1 Checkout\n${criteria.map((c) => `- [ ] ${c}`).join('\n')}\n`);
    await writeFile(join(root, 'brief.md'), brief);
    return root;
}
const run = (root, ...a) => spawnSync(process.execPath, [cli, 'brief-check', 'brief.md', ...a], { cwd: root, encoding: 'utf8', env: cleanEnv() });
test('CLI: contradictions exit 1; uncovered rules are warnings unless --strict', async () => {
    const bad = await project(BRIEF, ['Accounts are locked after 3 failed login attempts']);
    const r = run(bad);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, /CONTRADICTION \(number\)/);
    const gaps = await project(BRIEF, ['Accounts are locked after 5 failed login attempts']);
    const warn = run(gaps);
    assert.equal(warn.status, 0, warn.stdout + warn.stderr);
    assert.match(warn.stdout, /warning: uncovered brief rule/);
    const strict = run(gaps, '.okproof', '--strict');
    assert.equal(strict.status, 1);
    assert.match(strict.stdout, /UNCOVERED brief rule/);
    const json = run(gaps, '.okproof', '--json');
    assert.equal(JSON.parse(json.stdout).uncovered.length >= 1, true);
});
test('CLI: missing files and empty proof folders exit 2', async () => {
    const root = await project(BRIEF, ['x']);
    assert.equal(spawnSync(process.execPath, [cli, 'brief-check', 'nope.md'], { cwd: root, encoding: 'utf8', env: cleanEnv() }).status, 2);
    assert.equal(spawnSync(process.execPath, [cli, 'brief-check'], { cwd: root, encoding: 'utf8', env: cleanEnv() }).status, 2);
    assert.equal(run(root, '--bogus').status, 2);
});
