import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { buildLedger, parseProof, type TestOutcome } from '../src/index.js';
import { claimedCriteria } from '../src/proof.js';

const proofText = (n: number): string => `## #9 Big\n${Array.from({ length: n }, (_, i) => `- [ ] criterion number ${i + 1}`).join('\n')}\n`;

test('buildLedger handles 20k outcomes x 200 criteria in under a second', () => {
  const proof = parseProof(proofText(200));
  const outcomes: TestOutcome[] = Array.from({ length: 20_000 }, (_, i) => ({
    title: `test ${i} [okproof:9.${(i % 200) + 1}]`,
    status: 'passed',
    assertions: 1,
  }));
  const t0 = Date.now();
  const ledger = buildLedger(proof, outcomes);
  const ms = Date.now() - t0;
  assert.equal(ledger.proven, true);
  assert.equal(ledger.entries[0]!.tests.length, 100);
  assert.ok(ms < 1000, `took ${ms} ms`);
});

test('a title that repeats a tag lists the test once, in outcome order', () => {
  const proof = parseProof(proofText(2));
  const ledger = buildLedger(proof, [
    { title: 'a [okproof:9.1] [okproof:9.1] [okproof:9.2]', status: 'passed', assertions: 1 },
    { title: 'b [okproof:9.1]', status: 'passed', assertions: 1 },
  ]);
  assert.deepEqual(ledger.entries[0]!.tests.map((t) => t.title[0]), ['a', 'b']);
  assert.equal(ledger.entries[1]!.tests.length, 1);
});

test('indexed lookup selects exactly the tests the linear filter selected', () => {
  const proof = parseProof(proofText(5));
  const title = fc.array(fc.constantFrom('x', ' ', '[okproof:9.1]', '[okproof:9.3]', '[okproof:9.5]', '[okproof:8.1]', '[okproof:9.x]'), { maxLength: 5 }).map((p) => p.join(''));
  fc.assert(
    fc.property(fc.array(fc.record({ title, status: fc.constantFrom('passed', 'failed', 'flaky', 'skipped') }), { maxLength: 30 }), (outcomes) => {
      const ledger = buildLedger(proof, outcomes);
      for (const e of ledger.entries) {
        const old = outcomes.filter((o) => claimedCriteria(o.title).includes(e.id));
        assert.deepEqual(e.tests, old);
      }
    }),
    { numRuns: 100 },
  );
});
