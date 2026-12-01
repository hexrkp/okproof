import { cleanEnv } from './helpers/clean-env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { caseIdToStableId, splitRow, tableCriteriaBody } from '../src/issue-table.js';
import { parseProof } from '../src/proof.js';
const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
const BODY = [
    'Some intro.',
    '',
    '## Test cases',
    '',
    '| ID | Case | Expected |',
    '| --- | --- | :-- |',
    '| S1 | Sign in | A member lands on the dashboard |',
    '| VCIT-H03 | Upload | The file shows in the list \\| with its size |',
    '| | blank row | ignored |',
    '',
    '## Findings',
    '',
    '| ID | Finding | Expected |',
    '| --- | --- | --- |',
    '| N1 | Typo | Fixed |',
].join('\n');
test('splitRow keeps an escaped pipe inside its cell', () => {
    assert.deepEqual(splitRow('| a | b \\| c | d |'), ['a', 'b | c', 'd']);
    assert.equal(splitRow('not a row'), undefined);
});
test('caseIdToStableId makes lower-case hyphenated ids and refuses empty ones', () => {
    assert.equal(caseIdToStableId('S1'), 's1');
    assert.equal(caseIdToStableId(' VCIT-H03 '), 'vcit-h03');
    assert.equal(caseIdToStableId('Case #12 (a)'), 'case-12-a');
    assert.equal(caseIdToStableId('---'), undefined);
});
test('the first table under the heading becomes criteria with the case id as the stable id', () => {
    const out = tableCriteriaBody(BODY, { heading: 'Test cases', idCol: 'ID', textCol: 'Expected' });
    assert.equal(out, '- [ ] {#s1} A member lands on the dashboard\n- [ ] {#vcit-h03} The file shows in the list | with its size\n');
    const proof = parseProof('## #9 T\n' + out);
    assert.deepEqual(proof.criteria.map((c) => c.id), ['9.s1', '9.vcit-h03']);
});
test('another heading, another table; column names are matched ignoring case', () => {
    const out = tableCriteriaBody(BODY, { heading: 'findings', idCol: 'id', textCol: 'finding' });
    assert.equal(out, '- [ ] {#n1} Typo\n');
});
test('errors say what is missing', () => {
    assert.throws(() => tableCriteriaBody(BODY, { heading: 'Nope', idCol: 'ID', textCol: 'Expected' }), /No heading "Nope"/);
    assert.throws(() => tableCriteriaBody(BODY, { heading: 'Test cases', idCol: 'Number', textCol: 'Expected' }), /no "Number" column/);
    assert.throws(() => tableCriteriaBody('no table here', { idCol: 'ID', textCol: 'Expected' }), /No markdown table/);
    const dup = '| ID | Expected |\n| - | - |\n| a1 | x |\n| A1 | y |\n';
    assert.throws(() => tableCriteriaBody(dup, { idCol: 'ID', textCol: 'Expected' }), /share the case id/);
});
test('a table inside a code fence is not a table', () => {
    const fenced = '```\n| ID | Expected |\n| - | - |\n| a | x |\n```\n';
    assert.throws(() => tableCriteriaBody(fenced, { idCol: 'ID', textCol: 'Expected' }), /No markdown table/);
});
test('okproof sync --table writes a proof file with the case ids, and --check notices an edited case', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'okproof-table-'));
    await writeFile(join(dir, 'issue.md'), BODY);
    const env = cleanEnv({ OKPROOF_NO_COMMENT: '1' });
    const base = ['sync', '--issue', '9', '--body-file', 'issue.md', '--table', 'Test cases', '--id-col', 'ID', '--text-col', 'Expected', '--title', 'Cases'];
    const w = spawnSync(process.execPath, [cli, ...base], { cwd: dir, encoding: 'utf8', env });
    assert.equal(w.status, 0, w.stdout + w.stderr);
    const proof = await readFile(join(dir, '.okproof', '9.md'), 'utf8');
    assert.match(proof, /\{#s1\} A member lands on the dashboard/);
    assert.equal(spawnSync(process.execPath, [cli, ...base, '--check'], { cwd: dir, encoding: 'utf8', env }).status, 0);
    await writeFile(join(dir, 'issue.md'), BODY.replace('lands on the dashboard', 'lands on the home page'));
    assert.equal(spawnSync(process.execPath, [cli, ...base, '--check'], { cwd: dir, encoding: 'utf8', env }).status, 1);
    const bad = spawnSync(process.execPath, [cli, 'sync', '--issue', '9', '--body-file', 'issue.md', '--table', 'Nope'], { cwd: dir, encoding: 'utf8', env });
    assert.equal(bad.status, 2);
    assert.match(bad.stderr, /--table: No heading "Nope"/);
});
test('okproof sync --table --push is refused before anything is sent to GitHub', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'okproof-table-push-'));
    const env = cleanEnv({ OKPROOF_NO_COMMENT: '1', GITHUB_REPOSITORY: 'okproof/okproof', GITHUB_TOKEN: 'x', GITHUB_API_URL: 'http://127.0.0.1:1' });
    const r = spawnSync(process.execPath, [cli, 'sync', '--issue', '9', '--table', 'Test cases', '--push'], { cwd: dir, encoding: 'utf8', env });
    assert.equal(r.status, 2);
    assert.match(r.stderr, /cannot be combined with --push/);
    // no connection attempt: the unreachable API address would have produced a fetch error instead
    assert.doesNotMatch(r.stderr, /ECONNREFUSED|fetch failed/i);
});
test('outer pipes are optional (GitHub Flavored Markdown tables)', () => {
    const body = 'ID | Expected\n--- | ---\nS1 | Works\nS2 | Also works\n';
    assert.equal(tableCriteriaBody(body, { idCol: 'ID', textCol: 'Expected' }), '- [ ] {#s1} Works\n- [ ] {#s2} Also works\n');
    assert.deepEqual(splitRow('a | b'), ['a', 'b']);
    assert.equal(splitRow('no pipes here'), undefined);
});
test('a pipe after two backslashes is a delimiter; after one it is a literal pipe', () => {
    assert.deepEqual(splitRow('| a\\\\| b |'), ['a\\', 'b']);
    assert.deepEqual(splitRow('| a\\| b |'), ['a| b']);
});
test('an id made only of digits still gets a letter, so the proof parser accepts it', () => {
    assert.equal(caseIdToStableId('7'), 'case-7');
    assert.equal(caseIdToStableId('S7'), 's7');
    const body = '| ID | Expected |\n| - | - |\n| 1 | One |\n| 2 | Two |\n';
    const out = tableCriteriaBody(body, { idCol: 'ID', textCol: 'Expected' });
    assert.deepEqual(parseProof('## #9 T\n' + out).criteria.map((c) => c.id), ['9.case-1', '9.case-2']);
});
test('a heading that ends in # keeps it unless a space precedes the closing run', () => {
    const body = '## C#\n\n| ID | Expected |\n| - | - |\n| a | x |\n';
    assert.equal(tableCriteriaBody(body, { heading: 'C#', idCol: 'ID', textCol: 'Expected' }), '- [ ] {#a} x\n');
    const closed = '## Cases ##\n\n| ID | Expected |\n| - | - |\n| a | x |\n';
    assert.equal(tableCriteriaBody(closed, { heading: 'Cases', idCol: 'ID', textCol: 'Expected' }), '- [ ] {#a} x\n');
});
test('a heading inside a code fence is not the heading; the real one is found', () => {
    const body = '```\n## Cases\n```\n\n## Cases\n\n| ID | Expected |\n| - | - |\n| real | yes |\n';
    assert.equal(tableCriteriaBody(body, { heading: 'Cases', idCol: 'ID', textCol: 'Expected' }), '- [ ] {#real} yes\n');
    const onlyFenced = '```\n## Cases\n```\n| ID | Expected |\n| - | - |\n| a | x |\n';
    assert.throws(() => tableCriteriaBody(onlyFenced, { heading: 'Cases', idCol: 'ID', textCol: 'Expected' }), /No heading "Cases"/);
});
test('fences follow the markdown rules: a different marker or a shorter run does not close one', () => {
    const body = '````\n```\n| ID | Expected |\n| - | - |\n| a | not a table, still fenced |\n````\n\n| ID | Expected |\n| - | - |\n| b | real |\n';
    assert.equal(tableCriteriaBody(body, { idCol: 'ID', textCol: 'Expected' }), '- [ ] {#b} real\n');
    const tilde = '~~~\n```\n| ID | Expected |\n| - | - |\n| a | fenced |\n~~~\n| ID | Expected |\n| - | - |\n| c | real |\n';
    assert.equal(tableCriteriaBody(tilde, { idCol: 'ID', textCol: 'Expected' }), '- [ ] {#c} real\n');
});
