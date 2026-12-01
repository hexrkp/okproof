import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { diffCriteria } from '../src/criteria-diff.js';
import { verifyFindings } from '../src/verify-findings.js';

// git prints a path with non-ASCII characters quoted ("caf\\303\\251") unless -z is used. Default settings are kept on purpose.
function git(cwd: string, ...args: string[]): string {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}
async function repo(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'okproof-nonascii-'));
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'config', 'user.email', 't@example.com');
  git(root, 'config', 'user.name', 't');
  git(root, 'config', 'commit.gpgsign', 'false');
  git(root, 'config', 'core.autocrlf', 'false');
  return root;
}
const commit = (root: string, message: string): string => {
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', message);
  return git(root, 'rev-parse', 'HEAD').trim();
};

test('a proof folder whose path has non-ASCII characters is still compared: a removed criterion and a quarantine change are reported', async () => {
  const root = await repo();
  const rel = 'packages/caf\u00e9/.okproof';
  const dir = join(root, 'packages', 'caf\u00e9', '.okproof');
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, '7.md'), '## #7 Thing\n- [ ] one\n- [ ] two\n');
  await writeFile(join(dir, 'quarantine.json'), '[]\n');
  const base = commit(root, 'base');
  await writeFile(join(dir, '7.md'), '## #7 Thing\n- [ ] one\n');
  await writeFile(join(dir, 'quarantine.json'), '[{"test":"x"}]\n');
  commit(root, 'pull request change');
  const changes = await diffCriteria(root, rel, base);
  assert.ok(changes.some((c) => c.kind === 'removed' && c.weakens), 'the removed criterion is seen: ' + JSON.stringify(changes.map((c) => c.kind)));
  assert.ok(changes.some((c) => c.kind === 'quarantine-changed'), 'the quarantine change is seen: ' + JSON.stringify(changes.map((c) => c.kind)));
});

test('verify-findings scope: a changed file with non-ASCII characters in its name is in scope for --base', async () => {
  const root = await repo();
  await writeFile(join(root, 'README.md'), 'hello\n');
  const base = commit(root, 'base');
  await writeFile(join(root, 'caf\u00e9.ts'), 'const price = 42;\n');
  commit(root, 'add the file');
  const [r] = await verifyFindings([{ id: '1', title: 't', claim: 'the price is 42', file: 'caf\u00e9.ts', quote: 'const price = 42;' } as never], { cwd: root, base });
  assert.notEqual(r!.verdict, 'outside-scope', JSON.stringify(r));
});
