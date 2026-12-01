import { cleanEnv } from './helpers/clean-env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderMatrixHtml, matrixFromLedgers } from '../src/matrix.js';
const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
const run = (cwd, args) => spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8', env: cleanEnv({ OKPROOF_NO_COMMENT: '1' }) });
const pass = (name, file) => `<testcase classname="c" name="${name}" file="${file}"><system-out>asserted</system-out></testcase>`;
const fail = (name) => `<testcase classname="c" name="${name}"><failure message="boom"/></testcase>`;
/** Issue 1 and 2 in .okproof, issue 3 in other/, plus an empty folder. */
async function repo(results) {
    const root = await mkdtemp(join(tmpdir(), 'okproof-matrix-'));
    await mkdir(join(root, '.okproof'));
    await mkdir(join(root, 'other'));
    await mkdir(join(root, 'empty'));
    await writeFile(join(root, '.okproof', '1.md'), '## #1 Login\n- [ ] {#ok} login works\n- [ ] {#bad} bad password is refused\n- [ ] {#gap} lockout after five tries\n');
    await writeFile(join(root, '.okproof', '2.md'), '## #2 Cart\n- [ ] {#add} add to cart\n- [ ] {#rm} remove from cart\n');
    await writeFile(join(root, 'other', '3.md'), '## #3 Export\n- [ ] {#csv} csv export\n');
    await writeFile(join(root, 'junit.xml'), `<testsuite>${results}</testsuite>`);
    return root;
}
const MIXED = pass('login [okproof:1.ok]', 'tests/login.test.js') + fail('refuse [okproof:1.bad]') + pass('add [okproof:2.add]', 'tests/cart.test.js') + fail('rm [okproof:2.rm]') + pass('csv [okproof:3.csv]', 'tests/export.test.js');
test('matrix: several issues in several folders, unmet first, summary counts', async () => {
    const root = await repo(MIXED);
    const r = run(root, ['matrix', '--results', 'junit.xml', '--dir', '.okproof', '--dir', 'other', '--json']);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    const doc = JSON.parse(r.stdout);
    assert.equal(doc.command, 'matrix');
    assert.equal(doc.schemaVersion, 1);
    assert.equal(doc.ok, false);
    assert.deepEqual(doc.summary, { criteria: 6, met: 3, unmet: 3, byVerdict: { failed: 2, untested: 1 } });
    assert.deepEqual(doc.issues.map((i) => [i.issue, i.dir]), [['1', '.okproof'], ['2', '.okproof'], ['3', 'other']]);
    // Unmet first: failed, then untested, then met.
    assert.deepEqual(doc.issues[0].criteria.map((c) => [c.id, c.verdict]), [['1.bad', 'failed'], ['1.gap', 'untested'], ['1.ok', 'met']]);
    assert.deepEqual(doc.issues[1].criteria.map((c) => c.id), ['2.rm', '2.add']);
    const ok = doc.issues[0].criteria[2];
    assert.equal(ok.met, true);
    assert.equal(ok.tests[0].file, 'tests/login.test.js');
    assert.equal(typeof ok.level, 'number');
});
test('matrix text: summary line first, unmet rows before met rows, tests with file', async () => {
    const root = await repo(MIXED);
    const out = run(root, ['matrix', '--results', 'junit.xml', '--dir', '.okproof', '--dir', 'other']).stdout;
    const lines = out.split('\n');
    assert.equal(lines[0], 'okproof matrix: 6 criteria, 3 met, 3 unmet (2 failed, 1 untested).');
    assert.ok(out.indexOf('1.bad') < out.indexOf('1.ok'));
    assert.ok(out.indexOf('1.gap') < out.indexOf('1.ok'));
    assert.match(out, /no test claims it/);
    assert.match(out, /login \[okproof:1\.ok\] \(passed, tests\/login\.test\.js\)/);
});
test('matrix exit codes: 0 when all met, 1 when any unmet, 0 with --report-only, 2 for usage errors', async () => {
    const all = await repo(pass('a [okproof:1.ok]', 'a.js') + pass('b [okproof:1.bad]', 'a.js') + pass('c [okproof:1.gap]', 'a.js') + pass('d [okproof:2.add]', 'a.js') + pass('e [okproof:2.rm]', 'a.js'));
    assert.equal(run(all, ['matrix', '--results', 'junit.xml']).status, 0);
    const mixed = await repo(MIXED);
    assert.equal(run(mixed, ['matrix', '--results', 'junit.xml']).status, 1);
    const ro = run(mixed, ['matrix', '--results', 'junit.xml', '--report-only']);
    assert.equal(ro.status, 0);
    assert.match(ro.stdout, /unmet/);
    assert.equal(run(mixed, ['matrix']).status, 2);
    assert.equal(run(mixed, ['matrix', '--results', 'junit.xml', '--bogus']).status, 2);
    assert.equal(run(mixed, ['matrix', '--results', 'junit.xml', '--dir', 'nope']).status, 2);
    assert.equal(run(mixed, ['matrix', '--results']).status, 2);
});
test('matrix: a folder with no proof files is noted, not a crash', async () => {
    const root = await repo(MIXED);
    const r = run(root, ['matrix', '--results', 'junit.xml', '--dir', 'empty', '--dir', 'other', '--json']);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const doc = JSON.parse(r.stdout);
    assert.equal(doc.summary.criteria, 1);
    assert.ok(doc.notes.some((n) => n.includes('empty') && n.includes('no proof files')));
    const only = run(root, ['matrix', '--results', 'junit.xml', '--dir', 'empty']);
    assert.equal(only.status, 0);
    assert.match(only.stdout, /0 criteria found/);
});
test('matrix: results that claim a criterion that does not exist do not crash and change nothing', async () => {
    const root = await repo(MIXED + pass('ghost [okproof:99.nothing]', 'ghost.js') + pass('ghost2 [okproof:1.nothing]', 'ghost.js'));
    const r = run(root, ['matrix', '--results', 'junit.xml', '--dir', '.okproof', '--json']);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    const doc = JSON.parse(r.stdout);
    assert.equal(doc.summary.criteria, 5);
    assert.equal(doc.summary.met, 2);
});
test('matrix --html writes a self-contained page and escapes hostile text', async () => {
    const hostile = `<script>alert("x")</script> & 'q'`;
    const root = await mkdtemp(join(tmpdir(), 'okproof-matrix-html-'));
    await mkdir(join(root, '.okproof'));
    await writeFile(join(root, '.okproof', '5.md'), `## #5 <img src=x onerror=alert(1)>\n- [ ] {#a} ${hostile}\n`);
    await writeFile(join(root, 'junit.xml'), `<testsuite><testcase classname="c" name="${'&lt;script&gt;alert(&quot;t&quot;)&lt;/script&gt; [okproof:5.a]'}" file="x&quot;&gt;&lt;b.js"/></testsuite>`);
    const r = run(root, ['matrix', '--results', 'junit.xml', '--html', 'm.html']);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const html = await readFile(join(root, 'm.html'), 'utf8');
    assert.ok(!html.includes('<script'), 'no raw script tag');
    assert.ok(!html.includes('<img'), 'no raw img tag');
    assert.ok(!html.includes('<b.js'));
    assert.match(html, /&lt;script&gt;alert\(&quot;x&quot;\)&lt;\/script&gt; &amp; &#39;q&#39;/);
    assert.match(html, /Content-Security-Policy/);
});
test('renderMatrixHtml escapes every string from a ledger, including verdicts and reasons', () => {
    const bad = '<script>"\'&';
    const m = matrixFromLedgers([{ dir: bad, ledger: { issue: bad, title: bad, proven: false, entries: [{ id: bad, text: bad, verdict: bad, reason: bad, tests: [{ title: bad, status: bad, file: bad }] }] } }], [bad], [bad]);
    const html = renderMatrixHtml(m);
    assert.equal(html.includes('<script>'), false);
    assert.equal(html.includes('<script'), false);
});
test('matrix: without --dir the default .okproof folder is used', async () => {
    const root = await repo(MIXED);
    const doc = JSON.parse(run(root, ['matrix', '--results', 'junit.xml', '--json']).stdout);
    assert.equal(doc.summary.criteria, 5);
});
test('control characters in criterion text and test titles never reach the text output', async () => {
    const { oneLine } = await import('../src/matrix.js');
    const ESC = String.fromCharCode(27);
    assert.equal(oneLine(`a${ESC}[31mred${ESC}[0m`), 'a?[31mred?[0m', 'the escape is replaced, so no terminal sequence survives');
    assert.equal(oneLine('line one\r\nline two\tend'), 'line one  line two end');
    assert.equal(oneLine(`bell${String.fromCharCode(7)} nul${String.fromCharCode(0)} del${String.fromCharCode(127)}`), 'bell? nul? del?');
    assert.equal(oneLine('plain text, unicode: naive cafe \u00e9 and \u4e2d\u6587'), 'plain text, unicode: naive cafe \u00e9 and \u4e2d\u6587', 'ordinary and non-Latin text is untouched');
    const t = Date.now();
    oneLine((ESC + 'x').repeat(500_000));
    assert.ok(Date.now() - t < 2000, `took ${Date.now() - t} ms`);
});
test('a proof file that does not parse is a problem: the matrix fails and says which file, instead of dropping its criteria', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'okproof-matrix-bad-'));
    const proofDir = join(dir, '.okproof');
    await mkdir(proofDir, { recursive: true });
    await writeFile(join(proofDir, '1.md'), '## #1 Good\n- [ ] works\n');
    await writeFile(join(proofDir, '2.md'), 'no heading here at all\n- [ ] orphan\n');
    await writeFile(join(dir, 'r.xml'), '<testsuite><testcase classname="a" name="works [okproof:1.1]" assertions="1"/></testsuite>');
    const run = (...a) => spawnSync(process.execPath, [cli, 'matrix', '--results', 'r.xml', ...a], { cwd: dir, encoding: 'utf8', env: cleanEnv({ OKPROOF_NO_COMMENT: '1' }) });
    const text = run();
    assert.equal(text.status, 1, text.stdout + text.stderr);
    assert.match(text.stdout, /PROBLEM .*2\.md/);
    assert.match(text.stdout, /1 proof file could not be read/);
    assert.match(text.stdout, /1\.1/, 'the readable criteria are still listed');
    const json = JSON.parse(run('--json').stdout);
    assert.equal(json.ok, false);
    assert.equal(json.problems.length, 1);
    assert.equal(run('--report-only').status, 0, '--report-only never fails');
    assert.match(renderMatrixHtml(matrixFromLedgers([], [], [], ['x/<script>alert(1)</script>.md: bad'])), /Problem:<\/strong> x\/&lt;script&gt;/, 'the problem text is escaped in the page');
});
test('a proof file the ledger builder skips (oversize) is a problem: the matrix fails instead of silently losing its criteria', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'okproof-matrix-skip-'));
    await mkdir(join(dir, '.okproof'), { recursive: true });
    await writeFile(join(dir, '.okproof', '1.md'), '## #1 Good\n- [ ] works\n');
    // a valid proof file, but over the size limit: readable and parseable, yet the ledger builder will not read it
    await writeFile(join(dir, '.okproof', '2.md'), '## #2 Big\n- [ ] never counted\n' + 'x'.repeat(2 * 1024 * 1024 + 10));
    await writeFile(join(dir, 'r.xml'), '<testsuite><testcase classname="a" name="works [okproof:1.1]" assertions="1"/></testsuite>');
    const text = run(dir, ['matrix', '--results', 'r.xml']);
    assert.equal(text.status, 1, text.stdout + text.stderr);
    assert.match(text.stdout, /PROBLEM .*2\.md: was not read: it is larger than/);
    assert.match(text.stdout, /1 proof file could not be read/);
    const json = JSON.parse(run(dir, ['matrix', '--results', 'r.xml', '--json']).stdout);
    assert.equal(json.ok, false);
    assert.equal(json.problems.length, 1);
});
