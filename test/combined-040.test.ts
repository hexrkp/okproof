// One project, every 0.4.0 mechanism at once: sharded results, a quarantined flaky test, linked issues
// the pull request requires, replay evidence for a committed repro, an incomplete run and a wrong build.
// Each case runs the real CLI, so the pieces are checked together and not only one at a time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { criteriaHash } from '../src/verify/ledger.js';
import { parseProof } from '../src/proof.js';
import { runCommit, runTime } from '../src/run-identity.js';

const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
const SHA_OK = 'a'.repeat(40);
const SHA_OLD = 'b'.repeat(40);
const REPRO = '{"version":1,"criterionId":"1.1"}';
const sha256 = (t: string): string => createHash('sha256').update(t).digest('hex');

const PROOF_1 = '## #1 Billing\n- [ ] A user can sign in with a password\n- [ ] Invoices show a prorated amount\n- [ ] The export lists every invoice\n';
const PROOF_2 = '## #2 Search\n- [ ] Search finds an invoice by number\n';

const tc = (name: string, extra = '') => `<testcase name="${name}" classname="c" assertions="2">${extra}</testcase>`;
const flakyRerun = '<flakyFailure message="first attempt"/>';
const suite = (body: string, commit?: string) =>
  `<testsuite name="shard" tests="${(body.match(/<testcase/g) ?? []).length}">${commit ? `<properties><property name="okproof.commit" value="${commit}"/></properties>` : ''}${body}</testsuite>`;

/** The scenario project. Shard a: sign in, invoice, the flaky export test. Shard b: the export's clean test and search. */
async function project(commit?: string): Promise<{ root: string; dir: string }> {
  const root = await mkdtemp(join(tmpdir(), 'okproof-c040-'));
  const dir = join(root, '.okproof');
  await mkdir(join(dir, 'repro'), { recursive: true });
  await mkdir(join(root, 'results'));
  await writeFile(join(dir, '1.md'), PROOF_1);
  await writeFile(join(dir, '2.md'), PROOF_2);
  await writeFile(join(root, 'results', 'shard-a.xml'), suite(tc('sign in [okproof:1.1]') + tc('invoice [okproof:1.2]') + tc('export flaky [okproof:1.3]', flakyRerun), commit));
  await writeFile(join(root, 'results', 'shard-b.xml'), suite(tc('export clean [okproof:1.3]') + tc('search [okproof:2.1]'), commit));
  await writeFile(join(dir, 'quarantine.json'), JSON.stringify([{ test: 'export flaky [okproof:1.3]', owner: 'team-billing', expires: '2999-01-01' }]));
  // A committed repro for 1.1 with a verify file that has no findings, as okproof verify leaves it.
  await writeFile(join(dir, 'repro', '1.1.json'), REPRO);
  await writeFile(join(dir, 'verify-1.json'), JSON.stringify({ issue: '1', title: 'Billing', baseUrl: 'http://x.test', criteriaHash: criteriaHash(parseProof(PROOF_1)), results: [] }));
  await writeFile(join(root, 'replays.json'), JSON.stringify({ at: new Date().toISOString(), results: [{ file: '1.1.json', sha256: sha256(REPRO), criterionId: '1.1', reproduced: false }] }));
  return { root, dir };
}

function okproof(root: string, args: string[], env: Record<string, string> = {}) {
  const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GITHUB_') && !k.startsWith('OKPROOF_') && k !== 'CI'));
  const r = spawnSync(process.execPath, [cli, ...args], { cwd: root, encoding: 'utf8', env: { ...clean, ...env } });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
}

const GATE = ['gate', '--results', 'results/*.xml', '--allow-quarantined', '--require-issues', '1,2', '--replays', 'replays.json', '--require-replays'];

test('combined: shards + quarantined flaky + required issues + replays pass together', async () => {
  const { root } = await project();
  const r = okproof(root, GATE);
  assert.equal(r.status, 0, r.out);
});

test('combined: each requirement still bites when the others are satisfied', async () => {
  const { root, dir } = await project();
  // A flaky test without quarantine blocks (verdict flaky, not failed).
  const noQuarantine = okproof(root, GATE.filter((a) => a !== '--allow-quarantined'));
  assert.equal(noQuarantine.status, 1, noQuarantine.out);
  // A linked issue with no proof file fails the one gate verdict.
  const missing = okproof(root, [...GATE.slice(0, 5), '1,2,3', ...GATE.slice(6)]);
  assert.equal(missing.status, 1, missing.out);
  assert.match(missing.out, /#?3/);
  // Without the second shard the export's clean test and search are gone: untested, not met.
  const oneShard = okproof(root, ['gate', '--results', 'results/shard-a.xml', '--allow-quarantined', '--require-issues', '1,2', '--replays', 'replays.json']);
  assert.equal(oneShard.status, 1, oneShard.out);
  // A replay that still reproduces the bug fails the gate even though every test passed.
  await writeFile(join(root, 'replays.json'), JSON.stringify({ results: [{ file: '1.1.json', sha256: sha256(REPRO), criterionId: '1.1', reproduced: true }] }));
  const reproduces = okproof(root, GATE);
  assert.equal(reproduces.status, 1, reproduces.out);
  assert.match(reproduces.out, /still reproduces/);
  // And a repro with no replay result at all is a problem once replays are required.
  await writeFile(join(root, 'replays.json'), JSON.stringify({ results: [] }));
  assert.equal(okproof(root, GATE).status, 1);
  assert.ok(dir.length > 0);
});

test('combined: ingest writes one ledger per issue with both shards, the quarantined test and one run identity', async () => {
  const { root, dir } = await project(SHA_OK);
  const r = okproof(root, ['ingest', '--results', 'results/*.xml', '--allow-quarantined'], { GITHUB_RUN_ID: '4242', GITHUB_RUN_ATTEMPT: '1', GITHUB_SHA: SHA_OK });
  assert.equal(r.status, 0, r.out);
  const l1 = JSON.parse(await readFile(join(dir, 'ledger-1.json'), 'utf8'));
  assert.deepEqual(l1.results.map((f: { path: string }) => f.path), ['results/shard-a.xml', 'results/shard-b.xml']);
  assert.deepEqual(l1.entries.map((e: { verdict: string }) => e.verdict), ['met', 'met', 'met']);
  assert.equal(l1.entries[2].quarantined[0].owner, 'team-billing');
  assert.equal(l1.proven, true);
  // One run identity, both field sets, and readers accept either.
  assert.equal(l1.run.commit, SHA_OK);
  assert.equal(l1.run.sha, SHA_OK);
  assert.equal(l1.run.run_id, '4242');
  assert.equal(l1.run.id, '4242.1');
  assert.equal(l1.run.at, l1.run.timestamp);
  assert.equal(runCommit({ sha: SHA_OK }), SHA_OK);
  assert.equal(runCommit(l1.run), SHA_OK);
  assert.equal(runTime({ timestamp: 'T' }), 'T');
  assert.equal(JSON.parse(await readFile(join(dir, 'ledger-2.json'), 'utf8')).proven, true);
});

test('combined: an incomplete run makes untested criteria partial, and a quarantined flaky test alone stays flaky', async () => {
  const { root, dir } = await project();
  await writeFile(join(dir, '2.md'), `${PROOF_2}- [ ] Search pages through results\n`);
  // A baseline of 10 testcases says the 4 that ran are not the whole suite.
  const r = okproof(root, ['ingest', '--results', 'results/*.xml', '--allow-quarantined'], { OKPROOF_BASELINE: '10' });
  const l2 = JSON.parse(await readFile(join(dir, 'ledger-2.json'), 'utf8'));
  assert.deepEqual(l2.entries.map((e: { verdict: string }) => e.verdict), ['met', 'partial'], r.out);
  assert.match(l2.entries[1].reason, /incomplete/);
  assert.ok(Array.isArray(l2.incomplete) && l2.incomplete.length > 0);
  assert.equal(l2.proven, false);
  const gate = okproof(root, ['gate', '--results', 'results/*.xml', '--allow-quarantined'], { OKPROOF_BASELINE: '10' });
  assert.equal(gate.status, 1, gate.out);
  // The flaky export test with no clean companion is flaky even when quarantined.
  await writeFile(join(root, 'results', 'shard-b.xml'), suite(tc('search [okproof:2.1]')));
  const alone = okproof(root, ['ingest', '--results', 'results/*.xml', '--allow-quarantined']);
  const l1 = JSON.parse(await readFile(join(dir, 'ledger-1.json'), 'utf8'));
  assert.equal(l1.entries[2].verdict, 'flaky', alone.out);
  assert.equal(l1.proven, false);
});

test('combined: results from another commit are wrong-build for every criterion, in every shard', async () => {
  const { root, dir } = await project(SHA_OLD);
  const ingest = okproof(root, ['ingest', '--results', 'results/*.xml', '--allow-quarantined'], { OKPROOF_EXPECT_COMMIT: SHA_OK });
  const l1 = JSON.parse(await readFile(join(dir, 'ledger-1.json'), 'utf8'));
  assert.deepEqual(l1.entries.map((e: { verdict: string }) => e.verdict), ['wrong-build', 'wrong-build', 'wrong-build'], ingest.out);
  assert.equal(l1.build.ok, false);
  const gate = okproof(root, [...GATE], { OKPROOF_EXPECT_COMMIT: SHA_OK });
  assert.equal(gate.status, 1, gate.out);
  // The same results are accepted when the expectation names their commit.
  const same = okproof(root, [...GATE], { OKPROOF_EXPECT_COMMIT: SHA_OLD });
  assert.equal(same.status, 0, same.out);
  // One shard from another commit is enough to fail the run.
  await writeFile(join(root, 'results', 'shard-b.xml'), suite(tc('export clean [okproof:1.3]') + tc('search [okproof:2.1]'), SHA_OK));
  const mixed = okproof(root, [...GATE], { OKPROOF_EXPECT_COMMIT: SHA_OK });
  assert.equal(mixed.status, 1, mixed.out);
});
