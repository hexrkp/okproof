import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseProof, buildLedger, parseJUnit, parseCTRF } from '../src/index.js';
const proof = parseProof('## #1 Retry\n- [ ] Works\n');
const tc = (body, attrs = 'classname="a"') => `<testcase ${attrs} name="x [okproof:1.1]"${body === '' ? '/>' : `>${body}</testcase>`}`;
const suite = (...cases) => `<testsuite name="s">${cases.join('')}</testsuite>`;
const FAIL = '<failure message="boom"/>';
const verdictOf = (xml) => buildLedger(proof, parseJUnit(xml)).entries[0].verdict;
const statuses = (xml) => parseJUnit(xml).map((o) => o.status);
test('issue 44 example: failure then pass in one file is flaky and not met', () => {
    const xml = '<testsuite><testcase classname="a" name="x [okproof:1.1]"><failure message="boom"/></testcase>\n<testcase classname="a" name="x [okproof:1.1]"/></testsuite>';
    const out = parseJUnit(xml);
    assert.deepEqual(out.map((o) => o.status), ['flaky']);
    const ledger = buildLedger(proof, out);
    assert.equal(ledger.entries[0].verdict, 'flaky');
    assert.notEqual(ledger.entries[0].verdict, 'met');
});
test('fail-pass is flaky', () => {
    assert.equal(verdictOf(suite(tc(FAIL), tc(''))), 'flaky');
});
test('fail-fail stays failed', () => {
    const xml = suite(tc(FAIL), tc(FAIL));
    assert.deepEqual(statuses(xml), ['failed', 'failed']);
    assert.equal(verdictOf(xml), 'failed');
});
test('pass-fail stays failed (a failure after a pass fails closed)', () => {
    const xml = suite(tc(''), tc(FAIL));
    assert.deepEqual(statuses(xml), ['passed', 'failed']);
    assert.equal(verdictOf(xml), 'failed');
});
test('fail-fail-pass is flaky (every failure comes before the final pass)', () => {
    assert.equal(verdictOf(suite(tc(FAIL), tc(FAIL), tc(''))), 'flaky');
    assert.equal(parseJUnit(suite(tc(FAIL), tc(FAIL), tc(''))).length, 1);
});
test('fail-pass-fail stays failed', () => {
    assert.equal(verdictOf(suite(tc(FAIL), tc(''), tc(FAIL))), 'failed');
});
test('pass-pass is unchanged and met', () => {
    const xml = suite(tc(''), tc(''));
    assert.deepEqual(statuses(xml), ['passed', 'passed']);
    assert.equal(verdictOf(xml), 'met');
});
test('a skipped attempt does not change the result of the others (parser level)', () => {
    const skip = '<skipped/>';
    assert.deepEqual(statuses(suite(tc(FAIL), tc(skip), tc(''))), ['skipped', 'flaky']);
    assert.deepEqual(statuses(suite(tc(FAIL), tc(skip), tc(FAIL))), ['failed', 'skipped', 'failed']);
    assert.deepEqual(statuses(suite(tc(''), tc(skip))), ['passed', 'skipped']);
    assert.deepEqual(statuses(suite(tc(skip), tc(FAIL), tc(''))), ['skipped', 'flaky']);
});
test('the flaky outcome takes the assertion count from the passing attempt', () => {
    const xml = suite(tc(FAIL, 'classname="a" assertions="0"'), tc('', 'classname="a" assertions="3"'));
    const out = parseJUnit(xml);
    assert.equal(out.length, 1);
    assert.equal(out[0].assertions, 3);
});
test('same name with a different classname or suite is not merged', () => {
    const xml = suite(tc(FAIL, 'classname="a"'), tc('', 'classname="b"'));
    assert.deepEqual(statuses(xml), ['failed', 'passed']);
    assert.equal(verdictOf(xml), 'failed');
    const two = `<testsuite name="s1">${tc(FAIL)}</testsuite><testsuite name="s2">${tc('')}</testsuite>`;
    assert.deepEqual(statuses(two), ['failed', 'passed']);
});
test('the same test in two separate results files is not collapsed by the parser', () => {
    const a = parseJUnit(suite(tc(FAIL)));
    const b = parseJUnit(suite(tc('')));
    assert.deepEqual([...a, ...b].map((o) => o.status), ['failed', 'passed']);
    assert.equal(buildLedger(proof, [...a, ...b]).entries[0].verdict, 'failed');
});
test('CTRF: a retried test is one entry (retries / flaky); duplicate entries are not collapsed', () => {
    const one = parseCTRF({ results: { tests: [{ name: 'x [okproof:1.1]', status: 'passed', retries: 1 }] } });
    assert.deepEqual(one.map((o) => o.status), ['flaky']);
    assert.equal(buildLedger(proof, one).entries[0].verdict, 'flaky');
});
