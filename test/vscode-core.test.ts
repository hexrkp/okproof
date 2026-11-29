import { test } from 'node:test';
import assert from 'node:assert/strict';
import { claimCounts, criterionHash, diagnose, findTags, indexCriteria, lensTitle, parseCriteria, tagAt } from '../editors/vscode/src/core.js';
import { parseProof } from '../src/proof.js';

const PROOF = `## #142 Pro upgrade
- [ ] A member can upgrade to Pro
- [x] {#pay E3} Payments are charged once
- [ ] {JSON} is valid
`;

test('parseCriteria agrees with the real proof parser on ids, lines and text', () => {
  const mine = parseCriteria(PROOF);
  const real = parseProof(PROOF);
  assert.deepEqual(mine.map((c) => c.id), real.criteria.map((c) => c.id));
  assert.deepEqual(mine.map((c) => c.text), real.criteria.map((c) => c.text));
  assert.deepEqual(mine.map((c) => c.line), [1, 2, 3]);
});

test('findTags reads plain and hashed tags and tagAt locates the cursor', () => {
  const src = "test('a [okproof:142.1]', () => {});\nit('b [okproof:142.pay#a1b2]')";
  const tags = findTags(src);
  assert.deepEqual(tags.map((t) => [t.id, t.hash, t.line]), [['142.1', undefined, 0], ['142.pay', 'a1b2', 1]]);
  assert.equal(tagAt(src, 0, tags[0]!.start + 3)?.id, '142.1');
  assert.equal(tagAt(src, 0, 0), undefined);
});

test('diagnose flags malformed tags, unknown ids and changed text', () => {
  const index = indexCriteria([{ file: '/p/142.md', source: PROOF }]);
  const good = criterionHash('A member can upgrade to Pro');
  const src = [`ok [okproof:142.1#${good}]`, 'ok [okproof:142.1]', 'bad [okproof:999.1]', 'bad [okproof:142]', 'bad [okproof:142.1#zzzz]', 'stale [okproof:142.1#0000]'].join('\n');
  const codes = diagnose(src, index).map((p) => [p.line, p.code]);
  assert.deepEqual(codes, [[2, 'unknown-id'], [3, 'malformed-tag'], [4, 'malformed-tag'], [5, 'text-changed']]);
});

test('scanning stays linear on hostile input', () => {
  const src = '[okproof:'.repeat(50_000) + 'a'.repeat(50_000);
  const t = Date.now();
  diagnose(src, new Map());
  assert.ok(Date.now() - t < 2000);
});

test('claimCounts and lensTitle summarize a ledger', () => {
  const m = claimCounts([{ entries: [{ id: '142.1', verdict: 'met', tests: [{ title: 'x', status: 'passed' }, { title: 'y', status: 'failed' }] }, { id: '142.2', tests: [] }] }]);
  assert.equal(lensTitle(m.get('142.1')), 'okproof: 2 tests claim this (1 passed) - met');
  assert.equal(lensTitle(m.get('142.2')), 'okproof: no test claims this');
  assert.equal(lensTitle(undefined), 'okproof: no test claims this');
});
