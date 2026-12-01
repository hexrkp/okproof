import { cleanEnv } from './helpers/clean-env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { claimedCriteria, parseProof } from '../src/proof.js';
import { buildLedger } from '../src/ledger.js';
import { evaluateGate } from '../src/gate.js';
import { lintTests } from '../src/lint.js';
import { claimedTags, criterionTextHash, formatTag, staleTagProblems } from '../src/taghash.js';
import { criterionHash as vscodeHash } from '../editors/vscode/src/core.js';
const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
test('hash is the first 4 hex of sha256 of the normalised text, and the VS Code extension agrees', () => {
    const want = createHash('sha256').update('a member can upgrade').digest('hex').slice(0, 4);
    assert.equal(criterionTextHash('  A  Member can\n upgrade '), want);
    assert.equal(vscodeHash('  A  Member can\n upgrade '), want);
    assert.equal(formatTag('142.3', 'A member can upgrade'), `[okproof:142.3#${want}]`);
});
test('tags with and without a hash both claim the criterion', () => {
    const title = 'works [okproof:142.1] and [okproof:142.login#a1b2]';
    assert.deepEqual(claimedCriteria(title), ['142.1', '142.login']);
    assert.deepEqual(claimedTags(title), [{ id: '142.1' }, { id: '142.login', hash: 'a1b2' }]);
    // A malformed hash is not a tag at all.
    assert.deepEqual(claimedCriteria('x [okproof:142.1#zz] [okproof:142.2#a1b2c]'), []);
});
test('gate reports a hashed tag whose criterion text changed; unhashed and matching tags are fine', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'okproof-th-'));
    try {
        const text = 'A member can upgrade to Pro';
        const fresh = '## #5 T\n- [ ] ' + text + '\n';
        await writeFile(join(dir, '5.md'), fresh);
        const pass = (title) => [{ title, status: 'passed', assertions: 1 }];
        const proof = parseProof(fresh);
        const run = async (title) => {
            await writeFile(join(dir, 'ledger-5.json'), JSON.stringify(buildLedger(proof, pass(title))));
            return evaluateGate(dir);
        };
        assert.equal((await run('t [okproof:5.1]')).ok, true);
        assert.equal((await run(`t ${formatTag('5.1', text)}`)).ok, true);
        const stale = await run('t [okproof:5.1#0000]');
        assert.equal(stale.ok, false);
        assert.match(stale.problems.join('\n'), /criterion 5\.1 text changed since this test was tagged/);
        assert.match(stale.problems.join('\n'), /okproof tag-hash 5\.1/);
        assert.equal(staleTagProblems(proof, buildLedger(proof, pass('t [okproof:5.1]'))).length, 0);
    }
    finally {
        await rm(dir, { recursive: true, force: true });
    }
});
test('lint reports a stale hashed tag in source, and the tag still counts as not dangling', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'okproof-th-lint-'));
    try {
        await mkdir(join(dir, '.okproof'));
        await mkdir(join(dir, 'tests'));
        await writeFile(join(dir, '.okproof', '5.md'), '## #5 T\n- [ ] A member can upgrade to Pro\n');
        const good = formatTag('5.1', 'A member can upgrade to Pro');
        await writeFile(join(dir, 'tests', 'a.spec.ts'), `test('member can upgrade to Pro ${good}', () => { expect(upgrade()).toBe('pro'); });\n`);
        assert.equal((await lintTests({ dir })).ok, true);
        await writeFile(join(dir, 'tests', 'a.spec.ts'), `test('member can upgrade to Pro [okproof:5.1#0000]', () => { expect(upgrade()).toBe('pro'); });\n`);
        const r = await lintTests({ dir });
        assert.equal(r.ok, false);
        assert.equal(r.staleTags.length, 1);
        assert.equal(r.dangling.length, 0);
        assert.match(r.lines.join('\n'), /STALE-TAG tests\/a\.spec\.ts:1 +criterion 5\.1 text changed since this test was tagged/);
    }
    finally {
        await rm(dir, { recursive: true, force: true });
    }
});
test('okproof tag-hash prints the hash and the tag; unknown id exits 1', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'okproof-th-cli-'));
    try {
        await mkdir(join(dir, '.okproof'));
        await writeFile(join(dir, '.okproof', '5.md'), '## #5 T\n- [ ] {#pay} Payments are charged once\n');
        const run = (...a) => spawnSync(process.execPath, [cli, 'tag-hash', ...a], { cwd: dir, encoding: 'utf8', env: cleanEnv() });
        const ok = run('5.pay');
        assert.equal(ok.status, 0, ok.stderr);
        const h = criterionTextHash('Payments are charged once');
        assert.equal(ok.stdout.trim(), `${h}  [okproof:5.pay#${h}]`);
        assert.equal(run('5.nope').status, 1);
        assert.equal(run().status, 2);
    }
    finally {
        await rm(dir, { recursive: true, force: true });
    }
});
