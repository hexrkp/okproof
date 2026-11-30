import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Reporter, { shortEvidencePath, titleWithSuiteTags } from '../src/playwright.js';

test('a tag on a describe covers the tests inside it; a tag already in the title is not repeated', () => {
  assert.equal(titleWithSuiteTags('pays', ['', 'chromium', 'tests/pay.spec.ts', 'checkout [okproof:7.card]', 'pays'], '/repo/tests/pay.spec.ts'), 'pays [okproof:7.card]');
  assert.equal(titleWithSuiteTags('pays [okproof:7.card]', ['', 'chromium', 'f.spec.ts', 'checkout [okproof:7.card]', 'pays [okproof:7.card]'], '/repo/f.spec.ts'), 'pays [okproof:7.card]');
  assert.equal(titleWithSuiteTags('plain', ['', 'chromium', 'f.spec.ts', 'group', 'plain'], '/repo/f.spec.ts'), 'plain');
});

test('evidence paths lose the runner directory', () => {
  const cwd = process.platform === 'win32' ? 'C:\\work\\repo' : '/work/repo';
  const inside = process.platform === 'win32' ? 'C:\\work\\repo\\test-results\\a\\trace.zip' : '/work/repo/test-results/a/trace.zip';
  const outside = process.platform === 'win32' ? 'D:\\tmp\\trace.zip' : '/tmp/trace.zip';
  assert.equal(shortEvidencePath(inside, cwd), 'test-results/a/trace.zip');
  assert.equal(shortEvidencePath(outside, cwd), 'trace.zip');
  assert.equal(shortEvidencePath('relative/trace.zip', cwd), 'relative/trace.zip');
});

async function runReporter(config: unknown) {
  const dir = join(await mkdtemp(join(tmpdir(), 'okproof-pwr-')), '.okproof');
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, '7.md'), '## #7 Pay\n- [ ] {#card} card works\n');
  const r = new Reporter({ dir, github: true });
  r.onBegin(config as never);
  r.onTestEnd(
    { title: 'pays', titlePath: () => ['', 'chromium', 'pay.spec.ts', 'checkout [okproof:7.card]', 'pays'], id: 't1', location: { file: '/repo/pay.spec.ts' } } as never,
    { status: 'passed', retry: 0, duration: 10, attachments: [], steps: [{ category: 'expect' }] } as never,
  );
  const logs: string[] = [];
  const orig = console.log;
  console.log = (...a: unknown[]) => void logs.push(a.join(' '));
  try {
    await r.onEnd();
  } finally {
    console.log = orig;
  }
  return { dir, logs };
}

test('reporter: a describe-level tag is seen, and a normal run writes the ledger', async () => {
  const { dir, logs } = await runReporter({});
  const ledger = JSON.parse(await readFile(join(dir, 'ledger-7.json'), 'utf8'));
  assert.equal(ledger.entries[0].verdict, 'met');
  assert.ok(logs.some((l) => /criteria met/.test(l)));
});

test('reporter: a sharded run says it wrote no PR comment', async () => {
  const { logs } = await runReporter({ shard: { current: 1, total: 3 } });
  assert.ok(logs.some((l) => /sharded run, so no PR comment was written/.test(l)), logs.join('\n'));
});

test('a project or file name that contains a tag does not claim the criterion for its tests', () => {
  const path = ['', 'web [okproof:7.card]', 'tests/[okproof:7.card].spec.ts', 'checkout', 'pays'];
  assert.equal(titleWithSuiteTags('pays', path, '/repo/tests/[okproof:7.card].spec.ts'), 'pays');
});

test('without the test file, no suite title is read for tags', () => {
  assert.equal(titleWithSuiteTags('pays', ['', 'chromium', 'pay.spec.ts', 'checkout [okproof:7.card]', 'pays']), 'pays');
});
