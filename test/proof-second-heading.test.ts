// A second "##" heading that is not "## #<id>" must not silently donate its checkboxes to the first issue (#55).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseProof } from '../src/proof.js';

test('second plain heading with checkboxes is an error naming the line and heading', () => {
  assert.throws(
    () => parseProof('## #1 First\n- [ ] a\n## 2 Notes\n- [ ] b\n'),
    (e: Error) => /line 3/.test(e.message) && e.message.includes('"## 2 Notes"') && /## #<id> Title/.test(e.message) && /plain list items/.test(e.message),
  );
});

test('notes section without checkboxes still parses and is ignored', () => {
  const p = parseProof('## #1 First\n- [ ] a\n## Notes\nSome text\n- plain item\n### Sub\nmore\n');
  assert.deepEqual(p.criteria.map((c) => c.text), ['a']);
});

test('notes heading inside a code fence is ignored', () => {
  const p = parseProof('## #1 First\n- [ ] a\n```md\n## Notes\n- [ ] b\n```\n- [ ] c\n');
  assert.deepEqual(p.criteria.map((c) => c.text), ['a', 'c']);
});

test('second heading with checkboxes at the end of the file is an error', () => {
  assert.throws(() => parseProof('## #1 First\n- [ ] a\n## Later\n- [x] z'), /line 3.*"## Later"/);
});

test('two such headings: the first is reported', () => {
  assert.throws(() => parseProof('## #1 First\n- [ ] a\n## One\n- [ ] b\n## Two\n- [ ] c\n'), /line 3.*"## One"/);
});

test('a checkbox-free heading followed by one with checkboxes reports the later one', () => {
  assert.throws(() => parseProof('## #1 First\n- [ ] a\n## One\ntext\n## Two\n- [ ] c\n'), /line 5.*"## Two"/);
});

test('CRLF line endings', () => {
  assert.throws(() => parseProof('## #1 First\r\n- [ ] a\r\n## 2 Notes\r\n- [ ] b\r\n'), (e: Error) => /line 3/.test(e.message) && e.message.includes('"## 2 Notes"') && !e.message.includes('\r'));
  assert.equal(parseProof('## #1 First\r\n- [ ] a\r\n## Notes\r\ntext\r\n').criteria.length, 1);
});

test('second "## #<id>" heading is still rejected, level-3 headings unchanged', () => {
  assert.throws(() => parseProof('## #1 First\n- [ ] a\n## #2 Other\n- [ ] b\n'), /second issue heading "## #2"/);
  assert.equal(parseProof('## #1 First\n- [ ] a\n### Sub\n- [ ] b\n').criteria.length, 2);
});
