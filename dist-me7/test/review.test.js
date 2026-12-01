import { cleanEnv } from './helpers/clean-env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
const run = (cwd, args) => spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8', env: cleanEnv({ OKPROOF_NO_COMMENT: '1' }) });
function git(cwd, ...args) {
    const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
    assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
}
async function pr() {
    const root = await mkdtemp(join(tmpdir(), 'okproof-review-'));
    git(root, 'init', '-q', '-b', 'main');
    git(root, 'config', 'user.email', 't@example.com');
    git(root, 'config', 'user.name', 't');
    git(root, 'config', 'commit.gpgsign', 'false');
    await mkdir(join(root, '.okproof'));
    await mkdir(join(root, 'tests'));
    await writeFile(join(root, '.okproof', '7.md'), '## #7 Pay\n- [ ] {#card} card payment works\n- [ ] {#refund} refund works\n');
    await writeFile(join(root, 'tests', 'old.test.js'), "test('old [okproof:7.refund]', () => { expect(refund()).toBe(1); });\n");
    git(root, 'add', '-A');
    git(root, 'commit', '-qm', 'base');
    git(root, 'checkout', '-q', '-b', 'pr');
    await writeFile(join(root, '.okproof', '7.md'), '## #7 Pay\n- [ ] {#card} card payment works by card\n- [ ] {#refund} refund works\n');
    await writeFile(join(root, 'tests', 'pay.test.js'), "test('card [okproof:7.card]', () => { expect(pay()).toBe(true); });\n");
    git(root, 'add', '-A');
    git(root, 'commit', '-qm', 'change');
    await writeFile(join(root, 'junit.xml'), '<testsuite><testcase classname="pay" name="card [okproof:7.card]" file="tests/pay.test.js"/><testcase classname="old" name="old [okproof:7.refund]" file="tests/old.test.js"/></testsuite>');
    return root;
}
test('okproof review: one row per criterion with change, result and claiming test', async () => {
    const root = await pr();
    const r = run(root, ['review', '--results', 'junit.xml', '--base', 'main', '--json']);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const doc = JSON.parse(r.stdout);
    assert.equal(doc.rows.length, 2);
    const card = doc.rows.find((x) => x.id === '7.card');
    assert.match(card.change, /REWORDED/);
    assert.equal(card.was, 'card payment works');
    assert.equal(card.tests[0].file, 'tests/pay.test.js');
    assert.equal(card.tests[0].changed, true);
    const refund = doc.rows.find((x) => x.id === '7.refund');
    assert.equal(refund.change, undefined);
    assert.equal(refund.tests[0].changed, false);
});
test('okproof review: markdown has the table, the old text of a reworded criterion and the changed marker', async () => {
    const root = await pr();
    const out = run(root, ['review', '--results', 'junit.xml', '--base', 'main']).stdout;
    assert.match(out, /### okproof · reviewer table/);
    assert.match(out, /\| Criterion \| Change \| Result \| Level \| Claiming tests \| Flags \|/);
    assert.match(out, /_was:_ card payment works/);
    assert.match(out, /changed in this PR/);
    assert.match(out, /unchanged/);
});
test('okproof review without --base says the columns are blank; without --results it is a usage error', async () => {
    const root = await pr();
    assert.match(run(root, ['review', '--results', 'junit.xml']).stdout, /No base given/);
    assert.equal(run(root, ['review']).status, 2);
});
test('okproof review shows the warning that Playwright-style JUnit hides retries', async () => {
    const root = await pr();
    await writeFile(join(root, 'pw.xml'), '<testsuite name="a"><testcase classname="pay" name="card [okproof:7.card]" file="tests/pay.test.js"><system-out>[[ATTACHMENT|trace.zip]]</system-out></testcase></testsuite>');
    const out = run(root, ['review', '--results', 'pw.xml', '--base', 'main']).stdout;
    assert.match(out, /Playwright's JUnit output/);
    const j = JSON.parse(run(root, ['review', '--results', 'pw.xml', '--base', 'main', '--json']).stdout);
    assert.equal(j.warnings.length, 1);
});
test('okproof review judges levels with the gate policy: --min-level E4 does not show a weak result as met', async () => {
    const root = await pr();
    const lenient = JSON.parse(run(root, ['review', '--results', 'junit.xml', '--base', 'main', '--json']).stdout);
    const strict = JSON.parse(run(root, ['review', '--results', 'junit.xml', '--base', 'main', '--min-level', 'E4', '--json']).stdout);
    const pick = (d) => d.rows.find((x) => x.id === '7.card');
    assert.equal(pick(lenient).required, 2);
    assert.equal(pick(strict).required, 4);
    assert.notEqual(pick(strict).verdict, 'met', 'gate --min-level E4 would not call this met either');
});
