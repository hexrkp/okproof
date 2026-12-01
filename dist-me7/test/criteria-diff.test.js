import { cleanEnv } from './helpers/clean-env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { criteriaProblems, diffProof, weakening } from '../src/criteria-diff.js';
import { parseProof } from '../src/proof.js';
const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
const P = (body) => parseProof(`## #7 T\n${body}`);
const kinds = (a, b) => diffProof(P(a), P(b), '7').map((c) => c.kind);
test('unchanged criteria produce no change', () => {
    assert.deepEqual(kinds('- [ ] a\n- [ ] b\n', '- [ ] a\n- [ ] b\n'), []);
});
test('adding a criterion is not a weakening', () => {
    const c = diffProof(P('- [ ] a\n'), P('- [ ] a\n- [ ] b\n'), '7');
    assert.deepEqual(c.map((x) => x.kind), ['added']);
    assert.equal(weakening(c).length, 0);
});
test('removing a criterion is a weakening and names it', () => {
    const c = diffProof(P('- [ ] a\n- [ ] b\n'), P('- [ ] a\n'), '7');
    assert.deepEqual(c.map((x) => x.kind), ['removed']);
    assert.equal(c[0].text, 'b');
    assert.ok(c[0].weakens);
});
test('rewording at the same position is an edit and shows the old text', () => {
    const c = diffProof(P('- [ ] a user can pay by card\n'), P('- [ ] a user can pay\n'), '7');
    assert.deepEqual(c.map((x) => x.kind), ['edited']);
    assert.equal(c[0].was, 'a user can pay by card');
});
test('deleting a middle criterion shifts positional ids: the survivor is renumbered and the deletion is reported', () => {
    const kinds2 = diffProof(P('- [ ] one\n- [ ] two\n- [ ] three\n'), P('- [ ] one\n- [ ] three\n'), '7').map((c) => `${c.kind}:${c.text}`);
    assert.deepEqual(kinds2.sort(), ['removed:two', 'renumbered:three']);
});
test('stable ids survive reordering and deletion without renumbering', () => {
    const base = P('- [ ] {#a} one\n- [ ] {#b} two\n- [ ] {#c} three\n');
    const head = P('- [ ] {#c} three\n- [ ] {#a} one\n');
    const c = diffProof(base, head, '7');
    assert.deepEqual(c.map((x) => x.kind), ['removed']);
    assert.equal(c[0].text, 'two');
});
test('lowering the evidence level, adding pre and dropping {verify} are weakenings; raising a level is not', () => {
    assert.deepEqual(kinds('- [ ] {E3} a\n', '- [ ] {E1} a\n'), ['level-lowered']);
    assert.deepEqual(kinds('- [ ] a\n', '- [ ] {E4} a\n'), ['level-raised']);
    assert.ok(!diffProof(P('- [ ] a\n'), P('- [ ] {E4} a\n'), '7')[0].weakens);
    assert.deepEqual(kinds('- [ ] a\n', '- [ ] {pre} a\n'), ['pre-added']);
    const base = parseProof('## #7 T {verify}\n- [ ] a\n');
    const head = parseProof('## #7 T\n- [ ] a\n');
    assert.deepEqual(diffProof(base, head, '7').map((c) => c.kind), ['verify-dropped']);
});
test('a deleted proof file reports every criterion as removed with its file', () => {
    const c = diffProof(P('- [ ] a\n- [ ] b\n'), undefined, '7');
    assert.deepEqual(c.map((x) => x.kind), ['file-removed', 'file-removed']);
});
test('criteriaProblems is empty without weakening and names the override label when there is some', () => {
    assert.deepEqual(criteriaProblems(diffProof(P('- [ ] a\n'), P('- [ ] a\n- [ ] b\n'), '7')), []);
    const [msg] = criteriaProblems(diffProof(P('- [ ] a\n- [ ] b\n'), P('- [ ] a\n'), '7'));
    assert.match(msg, /okproof-criteria-change/);
    assert.match(msg, /REMOVED/);
});
// ------------------------------------------------------------------ end to end with a real git repo
function run(cwd, args, extraEnv = {}) {
    return spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8', env: cleanEnv({ OKPROOF_NO_COMMENT: '1', ...extraEnv }) });
}
function git(cwd, ...args) {
    const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
    assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
    return r.stdout;
}
async function repoWithPr(headProof) {
    const root = await mkdtemp(join(tmpdir(), 'okproof-crit-'));
    git(root, 'init', '-q', '-b', 'main');
    git(root, 'config', 'user.email', 't@example.com');
    git(root, 'config', 'user.name', 't');
    git(root, 'config', 'commit.gpgsign', 'false');
    await mkdir(join(root, '.okproof'));
    await writeFile(join(root, '.okproof', '7.md'), '## #7 Pay\n- [ ] {#card} card payment works\n- [ ] {#refund} refund works\n');
    git(root, 'add', '-A');
    git(root, 'commit', '-qm', 'base');
    git(root, 'checkout', '-q', '-b', 'pr');
    await writeFile(join(root, '.okproof', '7.md'), headProof);
    git(root, 'commit', '-qam', 'change');
    return root;
}
test('okproof criteria-diff: exits 1 and names the removed criterion; 0 with --allow-criteria-change', async () => {
    const root = await repoWithPr('## #7 Pay\n- [ ] {#card} card payment works\n');
    const r = run(root, ['criteria-diff', '--base', 'main']);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, /REMOVED: "refund works"/);
    assert.equal(run(root, ['criteria-diff', '--base', 'main', '--allow-criteria-change']).status, 0);
    const j = JSON.parse(run(root, ['criteria-diff', '--base', 'main', '--json']).stdout);
    assert.equal(j.ok, false);
    assert.equal(j.changes[0].kind, 'removed');
});
test('okproof criteria-diff: an added criterion is fine; no --base is a usage error', async () => {
    const root = await repoWithPr('## #7 Pay\n- [ ] {#card} card payment works\n- [ ] {#refund} refund works\n- [ ] {#void} void works\n');
    assert.equal(run(root, ['criteria-diff', '--base', 'main']).status, 0);
    assert.equal(run(root, ['criteria-diff']).status, 2);
});
test('okproof gate --base: a weakened criterion fails the gate even when every remaining test passes', async () => {
    const root = await repoWithPr('## #7 Pay\n- [ ] {#card} card payment works\n');
    await writeFile(join(root, 'junit.xml'), '<testsuite><testcase classname="pay" name="card [okproof:7.card]"/></testsuite>');
    const weakened = run(root, ['gate', '--results', 'junit.xml', '--base', 'main', '--min-level', 'E0']);
    assert.equal(weakened.status, 1, weakened.stdout + weakened.stderr);
    assert.match(weakened.stdout + weakened.stderr, /weakens the acceptance criteria/);
    const allowed = run(root, ['gate', '--results', 'junit.xml', '--base', 'main', '--allow-criteria-change', '--min-level', 'E0']);
    assert.equal(allowed.status, 0, allowed.stdout + allowed.stderr);
    const unguarded = run(root, ['gate', '--results', 'junit.xml', '--min-level', 'E0']);
    assert.equal(unguarded.status, 0, 'without --base the gate behaves as before');
});
test('a criterion with no level of its own is judged against the floor the gate runs with (--min-level)', () => {
    const base = P('- [ ] a\n');
    const head = P('- [ ] {E3} a\n');
    // default floor E2: pinning it to E3 is a raise
    assert.deepEqual(diffProof(base, head, '7').map((c) => c.kind), ['level-raised']);
    // floor E4: the unmarked criterion already required E4, so {E3} lowers it
    const lowered = diffProof(base, head, '7', 4);
    assert.deepEqual(lowered.map((c) => c.kind), ['level-lowered']);
    assert.match(lowered[0].detail ?? '', /E4 to E3/);
    assert.ok(lowered[0].weakens);
});
test('okproof criteria-diff and gate --base honour --min-level', async () => {
    const root = await repoWithPr('## #7 Pay\n- [ ] {#card} card payment works\n- [ ] {#refund E3} refund works\n');
    assert.equal(run(root, ['criteria-diff', '--base', 'main']).status, 0, 'default floor: a pinned E3 is a raise');
    const strict = run(root, ['criteria-diff', '--base', 'main', '--min-level', 'E4']);
    assert.equal(strict.status, 1, strict.stdout + strict.stderr);
    assert.match(strict.stdout, /LOWERED/);
});
test('proofDirRelative gives a plain relative path, whichever way the folder is spelled', async () => {
    const { proofDirRelative } = await import('../src/criteria-diff.js');
    const root = await mkdtemp(join(tmpdir(), 'okproof-rel-'));
    await mkdir(join(root, 'packages', 'a', '.okproof'), { recursive: true });
    assert.equal(proofDirRelative(root, join(root, 'packages', 'a', '.okproof')), 'packages/a/.okproof');
    assert.equal(proofDirRelative(root, join(root, 'packages', 'a', '..', 'a', '.okproof')), 'packages/a/.okproof');
    // a folder that does not exist yet (a new proof folder in the pull request)
    assert.equal(proofDirRelative(root, join(root, 'packages', 'new', '.okproof')), 'packages/new/.okproof');
});
