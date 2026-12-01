// A repro file is data from the repository: it is validated before replay (no browser, no network here).
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanEnv } from './helpers/clean-env.js';
import { MAX_REPRO_ACTIONS, parseRepro, validateRepro } from '../src/verify/schema.js';
import { replayOnly } from '../src/verify/run.js';

const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));

const good = (): Record<string, unknown> => ({
  version: 1,
  criterionId: '9.1',
  baseUrl: 'https://app.example.com/',
  actions: [
    { type: 'goto', url: '/' },
    { type: 'type', ref: 'e1', text: 'hello', role: 'textbox', name: 'Note', nth: 0 },
    { type: 'click', ref: 'e2', role: 'button', name: 'Save', nth: 0 },
    { type: 'press', key: 'Enter' },
    { type: 'setViewport', width: 375, height: 812 },
    { type: 'offline', on: true },
    { type: 'reload' },
    { type: 'back' },
    { type: 'forward' },
    { type: 'assertText', text: 'Saved', present: true },
    { type: 'assertUrl', includes: '/notes' },
    { type: 'assertNoProblems' },
    { type: 'assertCheck', check: { kind: 'fitsViewport', names: ['a'] } },
    { type: 'assertCheck', check: { kind: 'backRestored', path: '/x', heading: 'H' } },
    { type: 'assertCheck', check: { kind: 'notBlank' }, actor: 'B' },
  ],
  violations: [{ title: 'Lost', expected: 'kept', actual: 'gone', assertIndex: 9 }],
  detectors: [{ kind: 'console-error', title: 'boom' }],
  variants: [{ name: 'v', result: 'fails', note: 'n' }],
});

const bad = (mutate: (r: Record<string, unknown>) => void, file = 'repro/9.1.json'): void => {
  const r = good();
  mutate(r);
  assert.throws(() => validateRepro(r, file), (e: Error) => e.message.startsWith(`${file}: `));
};

test('a valid repro file passes and is returned as is', () => {
  const r = good();
  assert.equal(validateRepro(r, 'repro/9.1.json'), r);
  assert.equal(parseRepro(JSON.stringify(r), 'repro/9.1.json').criterionId, '9.1');
});

test('an unknown action type is rejected, naming the file and the index', () => {
  const r = good();
  (r.actions as unknown[])[1] = { type: 'eval', code: 'alert(1)' };
  assert.throws(() => validateRepro(r, 'repro/9.1.json'), /repro\/9\.1\.json: actions\[1\] has an unknown type "eval"/);
  bad((x) => { (x.actions as unknown[])[0] = { url: '/' }; });
  bad((x) => { (x.actions as unknown[])[0] = 'goto'; });
});

test('missing or mistyped top-level fields are rejected', () => {
  bad((x) => { delete x.actions; });
  bad((x) => { x.actions = 'goto'; });
  bad((x) => { x.actions = { length: 1 }; });
  bad((x) => { delete x.violations; });
  bad((x) => { x.detectors = {}; });
  bad((x) => { delete x.baseUrl; });
  bad((x) => { x.baseUrl = 42; });
  bad((x) => { x.criterionId = null; });
  bad((x) => { x.version = 2; });
  bad((x) => { x.checkLinks = 'yes'; });
  assert.throws(() => validateRepro([], 'f.json'), /f\.json: the top level is not a JSON object/);
  assert.throws(() => validateRepro(null, 'f.json'), /f\.json/);
});

test('action fields must have the right types', () => {
  const mutate = (i: number, patch: Record<string, unknown>) => bad((x) => { Object.assign((x.actions as Record<string, unknown>[])[i]!, patch); });
  mutate(0, { url: 5 });
  mutate(1, { text: 5 });
  mutate(1, { nth: 'a' });
  mutate(1, { nth: -1 });
  mutate(1, { nth: 1.5 });
  mutate(1, { role: null });
  mutate(2, { name: {} });
  mutate(3, { key: 1 });
  mutate(5, { on: 'true' });
  mutate(9, { present: 'no' });
  mutate(10, { includes: null });
  mutate(0, { actor: 5 });
  mutate(0, { actor: '' });
  mutate(12, { check: { kind: 'fitsViewport', names: 'a' } });
  mutate(12, { check: { kind: 'fitsViewport', names: [1] } });
  mutate(12, { check: { kind: 'rm-rf' } });
  mutate(12, { check: null });
  mutate(13, { check: { kind: 'backRestored', path: 3 } });
});

test('setViewport needs finite numbers from 200 to 4000', () => {
  for (const [width, height] of [[100, 812], [375, 99999], ['375', 812], [NaN, 812], [375, Infinity], [375, undefined]] as [unknown, unknown][]) {
    bad((x) => { (x.actions as unknown[])[4] = { type: 'setViewport', width, height }; });
  }
  // JSON has no NaN or Infinity: they arrive as null (or a string), which is also refused.
  assert.throws(() => parseRepro('{"version":1,"criterionId":"1","baseUrl":"http://x.test","violations":[],"detectors":[],"actions":[{"type":"setViewport","width":null,"height":500}]}', 'r.json'), /setViewport|needs width and height/);
});

test('violations, detectors and variants need the right shapes', () => {
  bad((x) => { x.violations = [{ title: 'a', expected: 'b' }]; });
  bad((x) => { x.violations = [{ title: 'a', expected: 'b', actual: 'c', assertIndex: 99 }]; });
  bad((x) => { x.violations = [{ title: 'a', expected: 'b', actual: 'c', assertIndex: -1 }]; });
  bad((x) => { x.violations = [{ title: 'a', expected: 'b', actual: 'c', assertIndex: '1' }]; });
  bad((x) => { x.violations = ['x']; });
  bad((x) => { x.detectors = [{ kind: 'k' }]; });
  bad((x) => { x.detectors = [null]; });
  bad((x) => { x.variants = [{ name: 'v', result: 'maybe' }]; });
  bad((x) => { x.variants = 'v'; });
});

test('an oversized action list is rejected', () => {
  const r = good();
  r.actions = Array.from({ length: MAX_REPRO_ACTIONS + 1 }, () => ({ type: 'reload' }));
  r.violations = [];
  assert.throws(() => validateRepro(r, 'repro/9.1.json'), new RegExp(`more than the limit of ${MAX_REPRO_ACTIONS}`));
  r.actions = Array.from({ length: MAX_REPRO_ACTIONS }, () => ({ type: 'reload' }));
  assert.doesNotThrow(() => validateRepro(r, 'repro/9.1.json'));
});

test('invalid JSON is reported by file name without quoting its content', () => {
  assert.throws(() => parseRepro('{"secret": "hunter2" nope', 'repro/9.1.json'), (e: Error) => /repro\/9\.1\.json: is not valid JSON/.test(e.message) && !e.message.includes('hunter2'));
});

async function withDir(files: Record<string, string>, fn: (dir: string) => Promise<void>): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), 'okproof-schema-'));
  try {
    await mkdir(join(dir, 'repro'), { recursive: true });
    for (const [name, body] of Object.entries(files)) await writeFile(join(dir, 'repro', name), body);
    await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('replayOnly rejects a bad repro file before any browser starts, naming the file', async () => {
  const unknown = JSON.stringify({ ...good(), actions: [{ type: 'teleport' }], violations: [] });
  await withDir({ '9.1.json': unknown }, async (dir) => {
    await assert.rejects(replayOnly({ dir, baseUrl: 'http://app.test' }), /repro\/9\.1\.json: actions\[0\] has an unknown type "teleport"/);
  });
  await withDir({ '9.1.json': JSON.stringify({ version: 1, criterionId: '9.1', baseUrl: 'http://app.test' }) }, async (dir) => {
    await assert.rejects(replayOnly({ dir, baseUrl: 'http://app.test' }), /repro\/9\.1\.json: actions is missing/);
  });
});

test('the CLI exits 2 with the file name for a bad repro file', async () => {
  await withDir({ '9.1.json': JSON.stringify({ version: 1, criterionId: '9.1', baseUrl: 'http://app.test', actions: [{ type: 'teleport' }], violations: [], detectors: [] }) }, async (dir) => {
    const r = spawnSync(process.execPath, [cli, 'verify', '--replay-only', '--dir', dir, '--url', 'http://app.test'], { encoding: 'utf8', env: cleanEnv() });
    assert.equal(r.status, 2, r.stderr);
    assert.match(r.stderr, /repro\/9\.1\.json: actions\[0\] has an unknown type/);
    assert.doesNotMatch(r.stderr, /TypeError|at .*\.js:\d+/);
  });
});
