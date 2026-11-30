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
  const files: Record<string, string> = {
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
  assert.equal(out.find((o) => o.title.includes('1.1'))!.status, 'failed');
  assert.equal(out.find((o) => o.title.includes('1.2'))!.status, 'skipped');
});
