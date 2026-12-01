import { cleanEnv } from './helpers/clean-env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, symlink } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzeSource, lintTests, readCapped, MAX_FILE_BYTES } from '../src/lint.js';
import { removeTrivial } from '../src/relevance.js';
import { evaluateGate } from '../src/gate.js';
import { explainCriterion } from '../src/explain.js';
import { readCriteria } from '../src/brief-check.js';
import { runBriefCheckCli } from '../src/brief-cli.js';
import { readQuarantine } from '../src/quarantine.js';
import { techniqueFindings } from '../src/techniques.js';
import { isRepoName, repoFromRemote, runDoctor } from '../src/doctor.js';
import { MAX_JSON_BYTES, MAX_PROOF_BYTES, parseProof, readJsonFileSafe, readProofFileSafe, readRegularFileCapped } from '../src/proof.js';
const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
const tmp = (p) => mkdtemp(join(tmpdir(), `okproof-${p}-`));
/** Symlink, or skip the test with a reason when the platform refuses (Windows without the privilege). */
async function link(t, target, path) {
    try {
        await symlink(target, path);
        return true;
    }
    catch (e) {
        if (e.code === 'EPERM') {
            t.skip('creating symlinks needs a privilege this account does not have (EPERM)');
            return false;
        }
        throw e;
    }
}
const PROOF = '## #5 Thing\n- [ ] One\n';
// ---------------------------------------------------------------- 1. trivial python assert
test('python trivial asserts are still recognised', () => {
    for (const line of ['assert True', 'assert (True)', 'assert 1, "msg"', 'assert  ( 1 )  ', 'assert\tTrue  ']) {
        assert.equal(removeTrivial(`${line}\n`).trim(), '', line);
    }
    assert.notEqual(removeTrivial('assert x\n').trim(), '');
    assert.notEqual(removeTrivial('assert 10\n').trim(), '');
});
test('python assert followed by a huge run of blanks lints in linear time', async () => {
    const root = await tmp('pyredos');
    await mkdir(join(root, '.okproof'));
    await writeFile(join(root, '.okproof', '5.md'), PROOF);
    await mkdir(join(root, 'tests'));
    const body = `def test_a():  # [okproof:5.1]\n    assert${' '.repeat(200_000)}x\n    ${'a'.repeat(300_000)}\n`;
    await writeFile(join(root, 'tests', 'test_a.py'), body);
    const t0 = Date.now();
    await lintTests({ dir: root });
    assert.ok(Date.now() - t0 < 2000, `took ${Date.now() - t0} ms`);
    const t1 = Date.now();
    removeTrivial(`assert${' '.repeat(200_000)}x`);
    removeTrivial(`assert True${' '.repeat(200_000)}x`);
    removeTrivial(`assert (${' '.repeat(200_000)}x`);
    assert.ok(Date.now() - t1 < 2000, `took ${Date.now() - t1} ms`);
    assert.equal(analyzeSource('def test_a():  # [okproof:5.1]\n    assert True\n', true).tests[0].weak, true);
});
// ---------------------------------------------------------------- 2. readCapped
test('readCapped: regular file ok; oversize and directory refused; cap counts bytes read', async () => {
    const d = await tmp('cap');
    await writeFile(join(d, 'a.txt'), 'hello');
    assert.equal(await readCapped(join(d, 'a.txt')), 'hello');
    await writeFile(join(d, 'big.txt'), Buffer.alloc(MAX_FILE_BYTES + 1, 97));
    assert.equal(await readCapped(join(d, 'big.txt')), undefined);
    assert.equal(await readCapped(d), undefined);
    const r = await readRegularFileCapped(join(d, 'a.txt'), 4);
    assert.deepEqual(r, { skipped: 'is larger than 4 bytes' });
    assert.deepEqual(await readRegularFileCapped(join(d, 'a.txt'), 5), { text: 'hello' });
});
test('readCapped refuses a symlink; lint skips a symlinked proof file', async (t) => {
    const root = await tmp('lnk');
    await mkdir(join(root, '.okproof'));
    await mkdir(join(root, 'tests'));
    await writeFile(join(root, 'secret.md'), '## #9 Outside\n- [ ] leaked criterion\n');
    await writeFile(join(root, 'real.txt'), 'x');
    if (!(await link(t, join(root, 'real.txt'), join(root, 'l.txt'))))
        return;
    assert.equal(await readCapped(join(root, 'l.txt')), undefined);
    await link(t, join(root, 'secret.md'), join(root, '.okproof', 'x.md'));
    await writeFile(join(root, '.okproof', '5.md'), PROOF);
    const res = await lintTests({ dir: root });
    assert.deepEqual(res.untested.map((u) => u.id), ['5.1']);
});
// ---------------------------------------------------------------- 3. safe readers
test('proof reader helpers: symlink, non-file and oversize are skipped', async (t) => {
    const d = await tmp('safe');
    await writeFile(join(d, 'ok.md'), PROOF);
    assert.ok('text' in (await readProofFileSafe(join(d, 'ok.md'))));
    await writeFile(join(d, 'big.md'), Buffer.alloc(MAX_PROOF_BYTES + 1, 97));
    assert.match((await readProofFileSafe(join(d, 'big.md'))).skipped, /larger than/);
    assert.ok('text' in (await readJsonFileSafe(join(d, 'big.md'))), 'JSON cap is larger than the proof cap');
    assert.ok(MAX_JSON_BYTES > MAX_PROOF_BYTES);
    assert.deepEqual(await readProofFileSafe(d), { skipped: 'is not a regular file' });
    if (await link(t, join(d, 'ok.md'), join(d, 'l.md')))
        assert.deepEqual(await readProofFileSafe(join(d, 'l.md')), { skipped: 'is a symlink' });
});
test('gate: a symlinked and an oversize proof file are not read and fail the gate without crashing', async (t) => {
    const root = await tmp('gate');
    const dir = join(root, '.okproof');
    await mkdir(dir);
    await writeFile(join(root, 'outside.md'), '## #8 Out\n- [ ] x\n');
    await writeFile(join(dir, 'big.md'), Buffer.alloc(MAX_PROOF_BYTES + 1, 97));
    const linked = await link(t, join(root, 'outside.md'), join(dir, 'x.md'));
    const g = await evaluateGate(dir, { allowEmpty: true });
    assert.equal(g.ok, false);
    assert.ok(g.problems.some((p) => p.startsWith('big.md: not read')), g.problems.join('\n'));
    if (linked)
        assert.ok(g.problems.some((p) => p.startsWith('x.md: not read, it is a symlink')), g.problems.join('\n'));
});
test('gate: a symlinked ledger is not followed', async (t) => {
    const root = await tmp('gled');
    const dir = join(root, '.okproof');
    await mkdir(dir);
    await writeFile(join(dir, '5.md'), PROOF);
    await writeFile(join(root, 'ledger.json'), '{}');
    if (!(await link(t, join(root, 'ledger.json'), join(dir, 'ledger-5.json'))))
        return;
    const g = await evaluateGate(dir, {});
    assert.ok(g.problems.some((p) => p.includes('ledger-5.json was not read, it is a symlink')), g.problems.join('\n'));
});
test('explain and brief-check skip symlinked and oversize proof files', async (t) => {
    const root = await tmp('expl');
    const dir = join(root, '.okproof');
    await mkdir(dir);
    await writeFile(join(root, 'outside.md'), '## #8 Out\n- [ ] secret criterion\n');
    await writeFile(join(dir, '5.md'), PROOF);
    await writeFile(join(dir, 'big.md'), `## #6 Big\n- [ ] huge criterion\n${'x'.repeat(MAX_PROOF_BYTES)}`);
    const linked = await link(t, join(root, 'outside.md'), join(dir, 'x.md'));
    // brief-check refuses to run on a folder with a proof file it cannot read (it would silently miss that file's criteria)
    await assert.rejects(readCriteria(dir), /was not read/);
    const clean = join(root, 'clean');
    await mkdir(clean);
    await writeFile(join(clean, '5.md'), PROOF);
    assert.deepEqual((await readCriteria(clean)).map((c) => c.id), ['5.1']);
    assert.equal((await explainCriterion({ id: '6.1', dirs: [dir], results: [] })).ok, false);
    if (linked)
        assert.equal((await explainCriterion({ id: '8.1', dirs: [dir], results: [] })).ok, false);
    assert.equal((await explainCriterion({ id: '5.1', dirs: [dir], results: [] })).ok, true);
});
test('quarantine and technique files: a symlink or oversize file is reported, never crashes', async (t) => {
    const d = await tmp('qt');
    await writeFile(join(d, 'quarantine.json'), Buffer.alloc(MAX_JSON_BYTES + 1, 32));
    const q = await readQuarantine(d);
    assert.ok(q.problems.some((p) => p.includes('was not read')), q.problems.join('\n'));
    const d2 = await tmp('qt2');
    await writeFile(join(d2, 'real.json'), '[]');
    if (!(await link(t, join(d2, 'real.json'), join(d2, 'quarantine.json'))))
        return;
    assert.ok((await readQuarantine(d2)).problems.some((p) => p.includes('it is a symlink')));
    await link(t, join(d2, 'real.json'), join(d2, 'diff-5.json'));
    const f = await techniqueFindings(d2, parseProof(PROOF));
    assert.ok(f.some((x) => x.message.includes('diff-5.json was not read')), JSON.stringify(f));
});
test('brief-check: an oversize brief is refused with a clear error', async () => {
    const d = await tmp('brief');
    await writeFile(join(d, 'huge.md'), Buffer.alloc(2 * 1024 * 1024 + 1, 97));
    await mkdir(join(d, '.okproof'));
    await writeFile(join(d, '.okproof', '5.md'), PROOF);
    const errs = [];
    const orig = console.error;
    console.error = (m) => void errs.push(String(m));
    try {
        assert.equal(await runBriefCheckCli([join(d, 'huge.md'), join(d, '.okproof')], () => { }), 2);
    }
    finally {
        console.error = orig;
    }
    assert.match(errs.join('\n'), /was not read: it is larger than/);
});
// ---------------------------------------------------------------- 4. review: file named HEAD
test('review works when a tracked file is literally named HEAD', async () => {
    const root = await tmp('revhead');
    const git = (...a) => assert.equal(spawnSync('git', a, { cwd: root, encoding: 'utf8' }).status, 0, a.join(' '));
    git('init', '-q', '-b', 'main');
    git('config', 'user.email', 't@example.com');
    git('config', 'user.name', 't');
    git('config', 'commit.gpgsign', 'false');
    await mkdir(join(root, '.okproof'));
    await mkdir(join(root, 'tests'));
    await writeFile(join(root, '.okproof', '7.md'), '## #7 Pay\n- [ ] {#card} card payment works\n');
    await writeFile(join(root, 'HEAD'), 'not a ref\n');
    git('add', '-A');
    git('commit', '-qm', 'base');
    git('checkout', '-q', '-b', 'pr');
    await writeFile(join(root, 'tests', 'pay.test.js'), "test('card [okproof:7.card]', () => { expect(pay()).toBe(true); });\n");
    git('add', '-A');
    git('commit', '-qm', 'change');
    await writeFile(join(root, 'junit.xml'), '<testsuite><testcase classname="pay" name="card [okproof:7.card]" file="tests/pay.test.js"/></testsuite>');
    const r = spawnSync(process.execPath, [cli, 'review', '--results', 'junit.xml', '--base', 'main', '--json'], { cwd: root, encoding: 'utf8', env: cleanEnv({ OKPROOF_NO_COMMENT: '1' }) });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const row = JSON.parse(r.stdout).rows.find((x) => x.id === '7.card');
    assert.equal(row.tests[0].changed, true);
});
// ---------------------------------------------------------------- 5. doctor
test('doctor: repo names with dot segments are rejected', () => {
    for (const bad of ['../x', 'x/..', './x', 'x/.', '..a/b', 'a/..b', '../..', '.../..'])
        assert.equal(isRepoName(bad), false, bad);
    assert.equal(isRepoName('owner/repo'), true);
    assert.equal(isRepoName('o.w-n/re.po'), true);
    assert.equal(repoFromRemote('git@github.com:../evil.git'), undefined);
    assert.equal(repoFromRemote('https://github.com/owner/..'), undefined);
    assert.equal(repoFromRemote('https://github.com/owner/repo.git'), 'owner/repo');
    assert.equal(repoFromRemote('git@github.com:owner/repo.git'), 'owner/repo');
});
test('doctor: the API URL must be https without credentials; no request is made otherwise', async () => {
    const root = await tmp('doc');
    let called = 0;
    const fetchImpl = (async () => {
        called++;
        return new Response('{}', { status: 404 });
    });
    for (const apiUrl of ['http://api.example.com', 'https://user:pw@api.example.com', 'https://api.example.com/?x=1', 'ftp://x']) {
        const r = await runDoctor({ cwd: root, repo: 'owner/repo', apiUrl, fetchImpl, token: 'tok' });
        assert.ok(r.checks.some((c) => c.id === 'github' && c.level === 'fail' && /https URL/.test(c.message)), apiUrl);
    }
    assert.equal(called, 0);
    const bad = await runDoctor({ cwd: root, repo: '../x', fetchImpl });
    assert.ok(bad.checks.some((c) => c.id === 'github' && c.level === 'fail'));
    assert.equal(called, 0);
    await runDoctor({ cwd: root, repo: 'owner/repo', apiUrl: 'https://ghe.example.com/api/v3', fetchImpl });
    assert.ok(called > 0);
});
