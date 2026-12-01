// Fixes from the 30 Nov 2026 external review: lint file discovery and JUnit status precedence.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { discoverTestFiles } from '../src/lint.js';
import { parseJUnit } from '../src/junit.js';
test('lint discovery: Cypress *.cy.* files and __tests__/ files are test files', async () => {
    const root = await mkdtemp(join(tmpdir(), 'okproof-disc-'));
    const files = {
        'cypress/e2e/login.cy.ts': 'it("x [okproof:1.1]", () => {});',
        'src/__tests__/util.ts': 'test("y [okproof:1.2]", () => {});',
        'src/util.ts': 'export const z = 1;',
        'docs/readme.cy.md': 'not source',
    };
    for (const [name, body] of Object.entries(files)) {
        await mkdir(join(root, name, '..'), { recursive: true });
        await writeFile(join(root, name), body);
    }
    const found = (await discoverTestFiles(root)).files.map((f) => f.replace(/\\/g, '/'));
    assert.ok(found.some((f) => f.endsWith('cypress/e2e/login.cy.ts')), 'Cypress file found');
    assert.ok(found.some((f) => f.endsWith('src/__tests__/util.ts')), '__tests__ file found');
    assert.ok(!found.some((f) => f.endsWith('src/util.ts')), 'plain source is not a test file');
    assert.ok(!found.some((f) => f.endsWith('readme.cy.md')), 'a non-source extension is not scanned');
});
test('JUnit: a testcase with both <skipped> and <failure> is failed, not skipped', () => {
    const xml = `<testsuite><testcase classname="a" name="both [okproof:1.1]"><skipped/><failure message="boom"/></testcase>` +
        `<testcase classname="a" name="only skipped [okproof:1.2]"><skipped/></testcase></testsuite>`;
    const out = parseJUnit(xml);
    assert.equal(out.find((o) => o.title.includes('1.1')).status, 'failed');
    assert.equal(out.find((o) => o.title.includes('1.2')).status, 'skipped');
});
import { loadResults } from '../src/results-merge.js';
test('results: Playwright-style JUnit gets a warning that retries are invisible; plain JUnit does not', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'okproof-pw-'));
    await writeFile(join(dir, 'pw.xml'), '<testsuites><testsuite name="a" tests="1"><testcase name="t [okproof:1.1]"><system-out>[[ATTACHMENT|trace.zip]]</system-out></testcase></testsuite></testsuites>');
    await writeFile(join(dir, 'plain.xml'), '<testsuites><testsuite name="a" tests="1"><testcase name="t [okproof:1.1]"/></testsuite></testsuites>');
    const pw = await loadResults(['pw.xml'], { cwd: dir });
    assert.equal(pw.warnings.length, 1);
    assert.match(pw.warnings[0], /Playwright's JUnit output/);
    assert.match(pw.warnings[0], /okproof reporter or CTRF/);
    assert.deepEqual((await loadResults(['plain.xml'], { cwd: dir })).warnings, []);
});
test('lint discovery: __tests__ files are found at any depth', async () => {
    const root = await mkdtemp(join(tmpdir(), 'okproof-disc2-'));
    await mkdir(join(root, 'src', '__tests__', 'deep', 'er'), { recursive: true });
    await writeFile(join(root, 'src', '__tests__', 'deep', 'er', 'x.ts'), 'test("z [okproof:1.1]", () => {});');
    const found = (await discoverTestFiles(root)).files.map((f) => f.replace(/\\/g, '/'));
    assert.ok(found.some((f) => f.endsWith('src/__tests__/deep/er/x.ts')), found.join(', '));
});
import { inDunderTests } from '../src/lint.js';
test('__tests__ detection is plain string code: right answers, and fast on a hostile path', () => {
    assert.equal(inDunderTests('__tests__/a.ts'), true);
    assert.equal(inDunderTests('src/__tests__/deep/er/x.tsx'), true);
    assert.equal(inDunderTests('src/__tests__/readme.md'), false);
    assert.equal(inDunderTests('src/my__tests__/x.ts'), false);
    assert.equal(inDunderTests('src/__tests__'), false);
    const hostile = '__tests__/'.repeat(60000) + 'x';
    const t = Date.now();
    assert.equal(inDunderTests(hostile), false);
    assert.ok(Date.now() - t < 1000, `took ${Date.now() - t} ms`);
});
