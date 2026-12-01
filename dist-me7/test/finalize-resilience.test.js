import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { finalize } from '../src/finalize.js';
test('finalize: a missing proof folder is "nothing to do", not a crash', async () => {
    const dir = join(await mkdtemp(join(tmpdir(), 'okproof-fin-')), 'nope');
    const r = await finalize([], { dir, github: false });
    assert.deepEqual(r.ledgers, []);
    assert.match(r.lines[0], /no proof folder/);
});
test('finalize: one malformed proof file does not stop the others', async () => {
    const dir = join(await mkdtemp(join(tmpdir(), 'okproof-fin-')), '.okproof');
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, '1.md'), '## #1 Good\n- [ ] works\n');
    await writeFile(join(dir, '2.md'), 'no heading here\n- [ ] orphan\n');
    const r = await finalize([], { dir, github: false });
    assert.equal(r.ledgers.length, 1);
    assert.equal(r.ledgers[0].issue, '1');
    assert.ok(r.lines.some((l) => /2\.md skipped/.test(l)));
});
