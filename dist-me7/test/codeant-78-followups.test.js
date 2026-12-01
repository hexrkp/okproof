import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseProof, MAX_JSON_BYTES } from '../src/proof.js';
import { unboundLedgerWarnings } from '../src/trust.js';
test('a second "##" heading indented by up to three spaces is still a heading; four spaces is a code block', () => {
    for (const indent of ['', ' ', '  ', '   ']) {
        assert.throws(() => parseProof(`## #1 First\n- [ ] a\n${indent}## 2 Notes\n- [ ] b\n`), /second "##" heading, line 3: "## 2 Notes"/, 'indent ' + indent.length);
    }
    // four spaces: indented code in Markdown, not a heading, so nothing changes for it
    assert.equal(parseProof('## #1 First\n- [ ] a\n    ## 2 Notes\n- [ ] b\n').criteria.length, 2);
    // a notes section with no checkboxes is still fine, however it is indented
    assert.equal(parseProof('## #1 First\n- [ ] a\n  ## Notes\nplain text\n').criteria.length, 1);
});
test('unboundLedgerWarnings does not read an oversize committed ledger into memory; it says it was not read', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'okproof-bigledger-'));
    await writeFile(join(dir, 'ledger-1.json'), Buffer.alloc(MAX_JSON_BYTES + 1, 32));
    const lines = await unboundLedgerWarnings(dir);
    assert.ok(lines.some((l) => l.includes('ledger-1.json was not read')), lines.join('\n'));
});
