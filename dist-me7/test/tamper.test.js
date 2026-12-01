import { cleanEnv } from './helpers/clean-env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertionCount, codeMask, declaredTitle, exitShortcut, isSnapshotPath, onlyMarker, parseDiff, skipMarker, tamperFindings } from '../src/tamper.js';
const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
// ------------------------------------------------------------------ line classifiers
test('skip markers: real skips are found, look-alikes and comments are not', () => {
    assert.ok(skipMarker("test.skip('x', () => {})"));
    assert.ok(skipMarker("  it.skip('x', () => {})"));
    assert.ok(skipMarker("xit('x', () => {})"));
    assert.ok(skipMarker('@pytest.mark.skip(reason="later")'));
    assert.ok(skipMarker('@Disabled'));
    assert.ok(skipMarker('t.Skip("later")'));
    assert.equal(skipMarker("exit('x')"), undefined, '"exit(" is not "xit("');
    assert.equal(skipMarker("// test.skip('x') was removed"), undefined);
    assert.equal(skipMarker('# @pytest.mark.skip is not used here'), undefined);
    assert.equal(skipMarker("test('skips nothing', () => {})"), undefined);
});
test('only markers: .only, fit and fdescribe, but not a longer name', () => {
    assert.ok(onlyMarker("test.only('x', () => {})"));
    assert.ok(onlyMarker("describe.only('x', () => {})"));
    assert.ok(onlyMarker("fit('x', () => {})"));
    assert.equal(onlyMarker("benefit('x')"), undefined, '"benefit(" is not "fit("');
    assert.equal(onlyMarker('// .only( was here'), undefined);
});
test('exit shortcuts: success exits only, not failures or look-alikes', () => {
    assert.ok(exitShortcut('process.exit(0);'));
    assert.ok(exitShortcut('    sys.exit(0)'));
    assert.ok(exitShortcut('os._exit(0)'));
    assert.ok(exitShortcut('exit(0)'));
    assert.equal(exitShortcut('process.exit(1)'), undefined);
    assert.equal(exitShortcut('myexit(0)'), undefined);
    assert.equal(exitShortcut('// process.exit(0) would hide this'), undefined);
});
test('declared titles: JavaScript, Python and Go; nothing else', () => {
    assert.equal(declaredTitle("  test('a user can sign in', async () => {"), 'a user can sign in');
    assert.equal(declaredTitle('it("works [okproof:1.1]", () => {'), 'works [okproof:1.1]');
    assert.equal(declaredTitle("test.skip('later', () => {"), 'later');
    assert.equal(declaredTitle('def test_user_can_sign_in(client):'), 'test_user_can_sign_in');
    assert.equal(declaredTitle('async def test_x():'), 'test_x');
    assert.equal(declaredTitle('func TestSignIn(t *testing.T) {'), 'TestSignIn');
    assert.equal(declaredTitle('const x = 1;'), undefined);
    assert.equal(declaredTitle("describe('a group', () => {"), undefined, 'a group is not a test');
    assert.equal(declaredTitle("test(someVariable, () => {})"), undefined);
});
test('assertion counting and snapshot paths', () => {
    assert.equal(assertionCount('expect(a).toBe(1); expect(b).toBe(2);'), 2);
    assert.equal(assertionCount('assert.equal(a, 1)'), 1);
    assert.equal(assertionCount('// expect(a).toBe(1)'), 0);
    assert.ok(isSnapshotPath('src/__snapshots__/a.test.ts.snap'));
    assert.ok(isSnapshotPath('a.test.ts.snap'));
    assert.ok(isSnapshotPath('tests/Foo.verified.txt'));
    assert.ok(!isSnapshotPath('src/snapshotter.ts'));
});
// ------------------------------------------------------------------ diff parsing
const DIFF = [
    'diff --git a/tests/a.test.js b/tests/a.test.js',
    'index 111..222 100644',
    '--- a/tests/a.test.js',
    '+++ b/tests/a.test.js',
    '@@ -3,2 +3,1 @@',
    "-test('old one', () => {",
    '--- this removed line starts with dashes and must not be read as a header',
    "+test.skip('old one', () => {",
    'diff --git a/tests/gone.test.js b/tests/gone.test.js',
    'deleted file mode 100644',
    '--- a/tests/gone.test.js',
    '+++ /dev/null',
    '@@ -1,1 +0,0 @@',
    "-test('only here', () => {});",
    'diff --git a/tests/new.test.js b/tests/new.test.js',
    'new file mode 100644',
    '--- /dev/null',
    '+++ b/tests/new.test.js',
    '@@ -0,0 +1,1 @@',
    "+test('brand new', () => {});",
    '',
].join('\n');
test('parseDiff: paths, added and deleted files, and content that looks like a header', () => {
    const files = parseDiff(DIFF);
    assert.deepEqual(files.map((f) => f.path), ['tests/a.test.js', 'tests/gone.test.js', 'tests/new.test.js']);
    assert.equal(files[0].removed.length, 2, 'the "--- ..." line inside the hunk is content');
    assert.equal(files[0].removed[0].line, 3);
    assert.equal(files[0].addedLines[0].line, 3);
    assert.ok(files[1].deleted && !files[1].added);
    assert.equal(files[1].path, 'tests/gone.test.js', 'a deleted file keeps its old path');
    assert.ok(files[2].added);
});
test('tamperFindings: a test that moved is not removed; a skip, a deleted test and a rewritten snapshot are', () => {
    const { findings } = tamperFindings(parseDiff(DIFF));
    const kinds = findings.map((f) => `${f.kind}:${f.file}`);
    assert.ok(kinds.includes('skip-added:tests/a.test.js'));
    assert.ok(kinds.includes('test-removed:tests/gone.test.js'), 'the deleted file held a test that is declared nowhere else');
    assert.ok(!kinds.includes('test-removed:tests/a.test.js'), '"old one" is still declared (now skipped, which is its own finding)');
    const moved = [
        'diff --git a/tests/a.test.js b/tests/b.test.js',
        'similarity index 90%',
        '--- a/tests/a.test.js',
        '+++ b/tests/b.test.js',
        '@@ -1,1 +1,1 @@',
        "-test('kept', () => { expect(1).toBe(1); });",
        "+test('kept', () => { expect(1).toBe(1); });",
        '',
    ].join('\n');
    assert.deepEqual(tamperFindings(parseDiff(moved)).findings, [], 'moved or renamed with the same title: nothing to report');
    const snap = ['diff --git a/__snapshots__/a.snap b/__snapshots__/a.snap', '--- a/__snapshots__/a.snap', '+++ b/__snapshots__/a.snap', '@@ -1,1 +1,1 @@', '-old', '+new', ''].join('\n');
    assert.equal(tamperFindings(parseDiff(snap)).findings[0].kind, 'snapshot-changed');
    const snapNew = ['diff --git a/__snapshots__/n.snap b/__snapshots__/n.snap', 'new file mode 100644', '--- /dev/null', '+++ b/__snapshots__/n.snap', '@@ -0,0 +1,1 @@', '+new', ''].join('\n');
    assert.deepEqual(tamperFindings(parseDiff(snapNew)).findings, [], 'a new snapshot is not a rewrite');
});
test('tamperFindings: fewer assertions is a warning, and not when a test was removed (that is reported already)', () => {
    const fewer = [
        'diff --git a/tests/a.test.js b/tests/a.test.js',
        '--- a/tests/a.test.js',
        '+++ b/tests/a.test.js',
        '@@ -2,3 +2,1 @@',
        '-expect(a).toBe(1);',
        '-expect(b).toBe(2);',
        '-expect(c).toBe(3);',
        '+expect(a).toBe(1);',
        '',
    ].join('\n');
    const f = tamperFindings(parseDiff(fewer)).findings;
    assert.equal(f.length, 1);
    assert.equal(f[0].severity, 'warn');
    assert.equal(f[0].kind, 'assertions-removed');
});
test('hostile input: a very long line and a very large diff are scanned quickly', () => {
    const long = 'x'.repeat(2_000_000);
    const lines = ['diff --git a/tests/a.test.js b/tests/a.test.js', '--- a/tests/a.test.js', '+++ b/tests/a.test.js', '@@ -0,0 +1,3 @@', `+${long}`, `+test('${'a'.repeat(100000)}`, '+test.skip(' + "'" + 'b'.repeat(500000), ''];
    const big = ['diff --git a/tests/b.test.js b/tests/b.test.js', '--- a/tests/b.test.js', '+++ b/tests/b.test.js', '@@ -0,0 +1,100000 @@'];
    for (let i = 0; i < 100000; i++)
        big.push(`+// line ${i}`);
    const t = Date.now();
    tamperFindings(parseDiff(lines.join('\n')));
    tamperFindings(parseDiff(big.join('\n')));
    assert.ok(Date.now() - t < 2000, `took ${Date.now() - t} ms`);
});
// ------------------------------------------------------------------ with a real git repository
function git(cwd, ...args) {
    const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
    assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
}
function run(cwd, args) {
    return spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8', env: cleanEnv({ OKPROOF_NO_COMMENT: '1' }) });
}
async function put(root, rel, body) {
    await mkdir(dirname(join(root, rel)), { recursive: true });
    await writeFile(join(root, rel), body);
}
const BASE_FILES = {
    '.okproof/7.md': '## #7 Pay\n- [ ] {#card} card payment works\n',
    'tests/pay.test.js': "test('card works [okproof:7.card]', () => {\n  expect(pay()).toBe(true);\n});\ntest('refund works', () => {\n  expect(refund()).toBe(true);\n});\n",
    'tests/__snapshots__/pay.test.js.snap': 'exports[`pay 1`] = `ok`;\n',
};
async function repoWithPr(change) {
    const root = await mkdtemp(join(tmpdir(), 'okproof-tamper-'));
    git(root, 'init', '-q', '-b', 'main');
    git(root, 'config', 'user.email', 't@example.com');
    git(root, 'config', 'user.name', 't');
    git(root, 'config', 'commit.gpgsign', 'false');
    for (const [rel, body] of Object.entries(BASE_FILES))
        await put(root, rel, body);
    git(root, 'add', '-A');
    git(root, 'commit', '-qm', 'base');
    git(root, 'checkout', '-q', '-b', 'pr');
    await change(root);
    git(root, 'add', '-A');
    git(root, 'commit', '-qm', 'change');
    return root;
}
test('okproof tamper-check: deleting a test, adding skip and only, rewriting a snapshot and exit(0) all fail; each is named', async () => {
    const root = await repoWithPr(async (r) => {
        await put(r, 'tests/pay.test.js', "test.skip('card works [okproof:7.card]', () => {\n  expect(pay()).toBe(true);\n});\ntest.only('extra', () => { process.exit(0); });\n");
        await put(r, 'tests/__snapshots__/pay.test.js.snap', 'exports[`pay 1`] = `changed`;\n');
    });
    const res = run(root, ['tamper-check', '--base', 'main']);
    assert.equal(res.status, 1, res.stdout + res.stderr);
    for (const want of [/skip-added|\.skip\( added/, /\.only\( added/, /process\.exit\(0\) added/, /test removed: refund works/, /snapshot file changed/])
        assert.match(res.stdout, want);
    assert.match(res.stdout, /okproof-test-change/);
    const j = JSON.parse(run(root, ['tamper-check', '--base', 'main', '--json']).stdout);
    assert.equal(j.ok, false);
    assert.ok(j.findings.some((f) => f.kind === 'test-removed' && f.file === 'tests/pay.test.js'));
    assert.equal(run(root, ['tamper-check', '--base', 'main', '--allow-test-change']).status, 0);
});
test('okproof tamper-check: adding tests, moving a test file and editing source are all fine', async () => {
    const root = await repoWithPr(async (r) => {
        await put(r, 'tests/extra.test.js', "test('one more', () => { expect(1).toBe(1); });\n");
        await mkdir(join(r, 'tests', 'moved'), { recursive: true });
        await rename(join(r, 'tests', 'pay.test.js'), join(r, 'tests', 'moved', 'pay.test.js'));
        await put(r, 'src/pay.js', 'export const pay = () => true;\n');
    });
    const res = run(root, ['tamper-check', '--base', 'main']);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.match(res.stdout, /no test was deleted/);
});
test('okproof tamper-check: no --base is a usage error', async () => {
    const root = await repoWithPr(async (r) => {
        await put(r, 'notes.txt', 'a change that is not a test');
    });
    assert.equal(run(root, ['tamper-check']).status, 2);
});
test('okproof gate --base: a skipped test fails the gate even though everything left passes; the flags control it', async () => {
    const root = await repoWithPr(async (r) => {
        await put(r, 'tests/pay.test.js', "test.skip('card works [okproof:7.card]', () => {\n  expect(pay()).toBe(true);\n});\n");
    });
    await put(root, 'junit.xml', '<testsuite><testcase classname="pay" name="card [okproof:7.card]"/></testsuite>');
    const base = ['gate', '--results', 'junit.xml', '--base', 'main', '--min-level', 'E0'];
    const blocked = run(root, base);
    assert.equal(blocked.status, 1, blocked.stdout + blocked.stderr);
    assert.match(blocked.stdout + blocked.stderr, /alters the tests in ways that can make a criterion pass/);
    assert.equal(run(root, [...base, '--allow-test-change']).status, 0, 'a reviewer allowed it');
    assert.equal(run(root, [...base, '--skip-tamper-check']).status, 0, 'the check can be turned off');
    assert.equal(run(root, ['gate', '--results', 'junit.xml', '--min-level', 'E0']).status, 0, 'without --base the gate behaves as before');
    await rm(join(root, 'junit.xml'));
});
test('action.yml: the tamper guard is wired from the base step to the gate, with a label override', async () => {
    const { readFile } = await import('node:fs/promises');
    const yml = await readFile(fileURLToPath(new URL('../../action.yml', import.meta.url)), 'utf8');
    assert.match(yml, /tamper-guard:/);
    assert.match(yml, /TAMPER_GUARD: \$\{\{ inputs\.tamper-guard \}\}/);
    assert.match(yml, /contains\(github\.event\.pull_request\.labels\.\*\.name, 'okproof-test-change'\)/);
    assert.match(yml, /extra\+=\(--allow-test-change\)/);
    assert.match(yml, /extra\+=\(--skip-tamper-check\)/);
    assert.match(yml, /extra\+=\(--skip-criteria-check\)/);
});
test('a marker inside a string or a trailing comment is data, not a skipped test', () => {
    // the detector's own tests are full of these
    assert.equal(skipMarker('assert.ok(skipMarker("test.skip(\'x\', () => {})"));'), undefined);
    assert.equal(skipMarker("const fixture = 'it.skip(\"x\")';"), undefined);
    assert.equal(onlyMarker('const t = `test.only(\'x\')`;'), undefined);
    assert.equal(exitShortcut("run('process.exit(0)');"), undefined);
    assert.equal(exitShortcut('const text = "sys.exit(0)"'), undefined);
    assert.equal(skipMarker("doThing(); // test.skip('x') comes later"), undefined);
    assert.equal(skipMarker('x = 1  # @pytest.mark.skip is documented here'), undefined);
    assert.equal(assertionCount("const s = 'expect(a).toBe(1)';"), 0, 'an assertion inside a string is not an assertion');
});
test('real code that also has strings on the line is still found', () => {
    assert.ok(skipMarker("test.skip('a title with exit(0) in it', () => {})"), 'the .skip( is code even though the title is a string');
    assert.ok(onlyMarker("describe.only('group', () => { it('x', () => {}); });"));
    assert.ok(exitShortcut("console.log('done'); process.exit(0);"), 'the exit is code after a string');
    assert.ok(skipMarker("it('a \\' quote', () => {}); xit('b', () => {})"), 'an escaped quote does not hide the next call');
    assert.equal(assertionCount("expect(a).toBe('expect(b)')"), 1, 'only the real expect counts');
});
test('codeMask is linear and survives an unterminated string and a hostile line', () => {
    const t = Date.now();
    codeMask("'" + 'a'.repeat(1_000_000));
    codeMask('"\\'.repeat(500_000));
    for (let i = 0; i < 50; i++)
        skipMarker('.skip('.repeat(20000));
    assert.ok(Date.now() - t < 2000, `took ${Date.now() - t} ms`);
});
test('more test files than the cap is an error, not a silent pass', () => {
    const diffs = [];
    for (let i = 0; i < 501; i++) {
        diffs.push(...parseDiff(`diff --git a/t${i}.test.ts b/t${i}.test.ts\n--- a/t${i}.test.ts\n+++ b/t${i}.test.ts\n@@ -1,1 +1,1 @@\n-x\n+y\n`));
    }
    const { findings } = tamperFindings(diffs);
    assert.ok(findings.some((f) => f.kind === 'too-many-files' && f.severity === 'error'));
    assert.equal(tamperFindings(diffs.slice(0, 500)).findings.some((f) => f.kind === 'too-many-files'), false);
});
