import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cell } from '../src/review.js';
const BS = '\\'; // one backslash
test('a pipe is escaped with a backslash', () => {
    assert.equal(cell('a|b'), `a${BS}|b`);
});
test('a backslash is escaped first, so one at the end of a criterion cannot swallow the cell separator', () => {
    assert.equal(cell(`ends with ${BS}`), `ends with ${BS}${BS}`);
});
test('a backslash before a pipe stays a backslash plus an escaped pipe', () => {
    assert.equal(cell(`x${BS}|y`), `x${BS}${BS}${BS}|y`);
});
test('line breaks become spaces', () => {
    assert.equal(cell('line one\nline two'), 'line one line two');
    assert.equal(cell('line one\r\nline two'), 'line one line two');
});
test('a less-than sign becomes an entity, so criterion text cannot inject HTML into the summary', () => {
    assert.equal(cell('<img src=x>'), '&lt;img src=x>');
});
