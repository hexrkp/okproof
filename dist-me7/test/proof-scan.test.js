// The heading and checkbox-item scans in proof.ts replaced two regular expressions that backtrack
// polynomially (CodeQL js/polynomial-redos). They must accept exactly what the expressions accepted,
// and run in linear time on hostile input.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareToIssueBody, issueBodyCriteria, matchHeading, matchItem, parseProof, splitStableId } from '../src/proof.js';
import { issueCriteria } from '../src/sync.js';
// The expressions the scans replaced, kept here only as the reference for the differential test.
const OLD_HEADING = /^##\s+#?([\w-]+)\s*(.*)$/;
const OLD_ITEM = /^\s*[-*]\s+\[[ xX]\]\s+(.+?)\s*$/;
/** Small deterministic generator (mulberry32), so a failure reproduces. */
function rng(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
const PIECES = [
    ' ', ' ', ' ', '\t', '  ', ' ', '　', '﻿', '\r', ' ', ' ',
    '-', '*', '#', '##', '[', ']', '[ ]', '[x]', '[X]', '[y]', '- [ ]', '* [x]', '## #',
    'a', 'Z', '7', '_', '142', 'sign-in', 'Title', 'x', '{#id}', '{E3 pre}', '{verify}', '.', ',', 'é', '\u{1f600}',
];
function randomLine(next) {
    const n = 1 + Math.floor(next() * 9);
    let s = '';
    for (let i = 0; i < n; i++)
        s += PIECES[Math.floor(next() * PIECES.length)];
    return s;
}
test('differential: the scans accept exactly what the old expressions accepted', () => {
    const next = rng(40);
    let headings = 0;
    let items = 0;
    const lines = [];
    // Generated noise, plus well-formed lines with generated spacing.
    for (let i = 0; i < 60000; i++)
        lines.push(randomLine(next));
    const ws = () => PIECES[Math.floor(next() * 4)] ?? ' ';
    for (let i = 0; i < 20000; i++) {
        const bullet = next() < 0.5 ? '-' : '*';
        const mark = [' ', 'x', 'X'][Math.floor(next() * 3)];
        lines.push(`${next() < 0.3 ? ws() : ''}${bullet}${ws()}[${mark}]${ws()}${next() < 0.2 ? ws() : ''}${randomLine(next)}${next() < 0.3 ? ws() + ws() : ''}`);
        lines.push(`##${ws()}${next() < 0.5 ? '#' : ''}${['142', 'abc-1', 'x_y', '7'][Math.floor(next() * 4)]}${next() < 0.7 ? ws() : ''}${randomLine(next)}`);
    }
    for (const line of lines) {
        const h = OLD_HEADING.exec(line);
        const nh = matchHeading(line);
        if (h) {
            headings++;
            assert.deepEqual(nh, { id: h[1], rest: h[2] }, JSON.stringify(line));
        }
        else
            assert.equal(nh, undefined, JSON.stringify(line));
        const it = OLD_ITEM.exec(line);
        const ni = matchItem(line);
        if (it) {
            items++;
            assert.equal(ni, it[1], JSON.stringify(line));
        }
        else
            assert.equal(ni, undefined, JSON.stringify(line));
    }
    // The corpus must exercise both outcomes, or the comparison proves nothing.
    assert.ok(headings > 1000, `headings seen: ${headings}`);
    assert.ok(items > 1000, `items seen: ${items}`);
});
test('differential: ordinary proof lines', () => {
    const cases = [
        '## #142 Upgrade works',
        '##   142',
        '## 142 {verify}',
        '## #abc-def   Title with   spaces  ',
        '##142',
        '### #1 x',
        '- [ ] sign in',
        '- [x] done {#id}',
        '* [X]   spaced   text  ',
        '   - [ ] indented',
        '\t- [ ] tab indented',
        '-[ ] no space',
        '- [] empty box',
        '- [ ]',
        '- [ ] ',
        '- [ ]  ',
        '- [ ]\t\t',
        '- [ ] {#sign-in E3 pre} text',
        'plain text',
        '',
    ];
    for (const line of cases) {
        const h = OLD_HEADING.exec(line);
        assert.deepEqual(matchHeading(line), h ? { id: h[1], rest: h[2] } : undefined, JSON.stringify(line));
        const it = OLD_ITEM.exec(line);
        assert.equal(matchItem(line), it ? it[1] : undefined, JSON.stringify(line));
    }
});
test('hostile input: 200 KB of spaces and dashes is scanned in linear time', () => {
    const n = 200_000;
    const hostile = [
        ' '.repeat(n),
        '-'.repeat(n),
        '- '.repeat(n / 2),
        `-${' '.repeat(n)}`,
        `##${' '.repeat(n)}`,
        `##${' '.repeat(n)}x`,
        `## #${'-'.repeat(n)}`,
        `- [ ]${' '.repeat(n)}`,
        `- [ ]${' '.repeat(n)}x${' '.repeat(n)}`,
        `${' '.repeat(n)}- [ ] x`,
        `- [ ] ${'- '.repeat(n / 2)}`,
        `- [ ]${' '.repeat(n)} ${' '.repeat(n)}`,
        `## #1${' '.repeat(n)} `,
    ];
    for (const line of hostile) {
        matchHeading(line);
        matchItem(line);
    }
    const started = performance.now();
    for (const line of hostile) {
        matchHeading(line);
        matchItem(line);
    }
    const elapsed = performance.now() - started;
    // A quadratic scan of 200,000 characters would take tens of seconds, so a limit of one second still catches it
    // while tolerating a slow, busy CI runner (the old 200 ms limit failed at 270 ms on a loaded Windows job).
    assert.ok(elapsed < 1000, `scanning hostile input took ${Math.round(elapsed)} ms`);
    // And through the parsers that call the scans.
    const parseStarted = performance.now();
    for (const line of [hostile[1], hostile[4], hostile[7], hostile[8]]) {
        parseProofSafe(`## #1 T
- [ ] ok
${line}
`);
        issueBodyCriteria(`${line}
- [ ] ok
`);
    }
    const parseElapsed = performance.now() - parseStarted;
    assert.ok(parseElapsed < 1000, `parsing hostile input took ${Math.round(parseElapsed)} ms`);
});
function parseProofSafe(text) {
    try {
        parseProof(text);
    }
    catch {
        /* a criterion with no text may throw; only the time matters here */
    }
}
test('parseProof and issueBodyCriteria keep their behaviour', () => {
    const p = parseProof('## #142 Upgrade {verify}\n- [ ] {#sign-in E3 pre} Signs in\n* [x] plain one\n   - [ ]   spaced   out  \n');
    assert.equal(p.issue, '142');
    assert.equal(p.title, 'Upgrade');
    assert.equal(p.requireVerify, true);
    assert.deepEqual(p.criteria.map((c) => [c.id, c.text, c.stableId, c.level, c.pre]), [
        ['142.sign-in', 'Signs in', 'sign-in', 3, true],
        ['142.2', 'plain one', undefined, undefined, undefined],
        ['142.3', 'spaced   out', undefined, undefined, undefined],
    ]);
    assert.deepEqual(issueBodyCriteria('intro\n- [ ] a   b\n* [x] {#id} c\r\n- not a box\n'), ['a b', 'c']);
    assert.throws(() => parseProof('- [ ] before heading\n## #1 T\n'), /heading/);
});
test('parseProof: checkboxes inside code fences are examples, not criteria', () => {
    const p = parseProof('## #7 Fenced\n- [ ] real one\n```md\n- [ ] an example in a fence\n```\n~~~\n- [ ] a tilde fence example\n~~~\n- [ ] real two\n');
    assert.deepEqual(p.criteria.map((c) => c.text), ['real one', 'real two']);
    // an unclosed fence swallows the rest, as markdown does
    assert.deepEqual(parseProof('## #7 T\n- [ ] a\n```\n- [ ] b\n').criteria.map((c) => c.text), ['a']);
});
test('parseProof: a second issue heading is an error; a plain section title is not', () => {
    assert.throws(() => parseProof('## #7 First\n- [ ] a\n## #8 Second\n- [ ] b\n'), /second issue heading "## #8"/);
    const p = parseProof('## #7 First\n- [ ] a\n## Notes\nplain text\n');
    assert.deepEqual(p.criteria.map((c) => c.text), ['a']);
    // checkboxes under a plain second heading are an error (see test/proof-second-heading.test.ts)
    assert.throws(() => parseProof('## #7 First\n- [ ] a\n## Notes\n- [ ] b\n'), /line 3/);
    // a heading inside a fence is not a heading
    assert.equal(parseProof('## #7 First\n- [ ] a\n```\n## #8 not real\n```\n').criteria.length, 1);
});
test('compareToIssueBody with the sync scanner agrees with okproof sync on fences and sections', () => {
    const proof = parseProof('## #7 T\n- [ ] Saves\n- [ ] Loads\n');
    const body = '## Acceptance criteria\n- [ ] Saves\n- [ ] Loads\n\n## Definition of done\n- [ ] Docs updated\n\n```\n- [ ] example\n```\n';
    const plain = compareToIssueBody(proof, body);
    assert.deepEqual(plain.onlyInIssue, ['Docs updated', 'example']);
    const same = compareToIssueBody(proof, body, (b) => issueCriteria(b).map((t) => splitStableId(t).text));
    assert.deepEqual(same, { onlyInIssue: [], onlyInProof: [] });
});
