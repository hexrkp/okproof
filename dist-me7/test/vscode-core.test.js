import { test } from 'node:test';
import assert from 'node:assert/strict';
import { claimCounts, safeVerdict, criterionHash, diagnose, findTags, indexCriteria, lensTitle, parseCriteria, tagAt } from '../editors/vscode/src/core.js';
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
    assert.equal(tagAt(src, 0, tags[0].start + 3)?.id, '142.1');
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
test('claimCounts survives hostile ledger shapes and skips invalid pieces', () => {
    const hostile = [
        null,
        42,
        'x',
        [],
        {},
        { entries: null },
        { entries: 'no' },
        { entries: [null, 7, 'a', [], { id: 5 }, { verdict: 'met' }, { id: 'bad.tests', tests: 'nope' }, { id: 'bad.elems', verdict: 'met', tests: [null, 1, 'x', {}, { title: 1, status: 'passed' }, { title: 't', status: 'passed' }] }] },
    ];
    const m = claimCounts(hostile);
    assert.deepEqual([...m.keys()], ['bad.tests', 'bad.elems']);
    assert.deepEqual(m.get('bad.tests'), { tests: 0, passed: 0, verdict: 'untested' });
    assert.deepEqual(m.get('bad.elems'), { tests: 1, passed: 1, verdict: 'met' });
    assert.equal(claimCounts(null).size, 0);
});
test('verdicts outside the known words are shown as unknown, never raw', () => {
    const evil = 'met\n[click](command:evil)' + 'x'.repeat(5000);
    const m = claimCounts([{ entries: [{ id: 'a.1', verdict: evil, tests: [{ title: 't', status: 'passed' }] }, { id: 'a.2', verdict: 7, tests: [{ title: 't', status: 'passed' }] }, { id: 'a.3', verdict: 'wrong-build', tests: [{ title: 't', status: 'failed' }] }] }]);
    assert.equal(lensTitle(m.get('a.1')), 'okproof: 1 test claims this (1 passed) - unknown');
    assert.equal(lensTitle(m.get('a.2')), 'okproof: 1 test claims this (1 passed) - unknown');
    assert.equal(lensTitle(m.get('a.3')), 'okproof: 1 test claims this (0 passed) - wrong-build');
    assert.equal(lensTitle({ tests: 1, passed: 1, verdict: evil }), 'okproof: 1 test claims this (1 passed) - unknown');
    for (const v of ['met', 'failed', 'unproven', 'untested', 'insufficient', 'flaky', 'partial', 'wrong-build'])
        assert.equal(safeVerdict(v), v);
});
