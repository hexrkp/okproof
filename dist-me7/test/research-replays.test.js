// Research findings B-21 / E-18: a committed repro needs a passing replay from this job.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { evaluateGate, readReplays } from '../src/gate.js';
import { finalize } from '../src/finalize.js';
import { criteriaHash } from '../src/verify/ledger.js';
import { parseProof } from '../src/proof.js';
import { parseGateArgs } from '../src/trust.js';
const REPRO = '{"version":1,"criterionId":"7.1"}';
const sha = (t) => createHash('sha256').update(t).digest('hex');
async function project() {
    const root = await mkdtemp(join(tmpdir(), 'okp-rep-'));
    const dir = join(root, '.okproof');
    await mkdir(join(dir, 'repro'), { recursive: true });
    const text = '## #7 Demo\n- [ ] First thing works\n';
    await writeFile(join(dir, '7.md'), text);
    await finalize([{ title: 'a [okproof:7.1]', status: 'passed', assertions: 1 }], { dir, github: false });
    await writeFile(join(dir, 'repro', '7.1.json'), REPRO);
    // A verify file with no findings, so the 0.3.0 rule (repro needs a verify file) is satisfied.
    await writeFile(join(dir, 'verify-7.json'), JSON.stringify({ issue: '7', title: 'Demo', baseUrl: 'http://x', criteriaHash: criteriaHash(parseProof(text)), results: [] }));
    return dir;
}
const entry = (over = {}) => ({ file: '7.1.json', sha256: sha(REPRO), criterionId: '7.1', reproduced: false, ...over });
test('without --replays the 0.3.0 behaviour is unchanged (repro plus verify file passes)', async () => {
    const dir = await project();
    try {
        assert.equal((await evaluateGate(dir)).ok, true);
    }
    finally {
        await rm(join(dir, '..'), { recursive: true, force: true });
    }
});
test('--require-replays: a repro with no replay results is a problem', async () => {
    const dir = await project();
    try {
        const g = await evaluateGate(dir, { requireReplays: true });
        assert.equal(g.ok, false);
        assert.match(g.problems.join('\n'), /repro\/7\.1\.json has no replay result from this job/);
    }
    finally {
        await rm(join(dir, '..'), { recursive: true, force: true });
    }
});
test('replays: a passing replay of the same file satisfies the gate; every other case is a problem', async () => {
    const dir = await project();
    try {
        assert.equal((await evaluateGate(dir, { replays: { results: [entry()] } })).ok, true);
        const cases = [
            [undefined, /was not replayed in this job/],
            [entry({ reproduced: true }), /still reproduces the bug/],
            [entry({ refused: true }), /leave the app origin/],
            [entry({ aborted: true }), /stopped before it finished/],
            [entry({ sha256: sha('other') }), /different version of the file/],
            [entry({ sha256: undefined }), /different version of the file/],
        ];
        for (const [e, re] of cases) {
            const g = await evaluateGate(dir, { replays: { results: e ? [e] : [] } });
            assert.equal(g.ok, false, String(re));
            assert.match(g.problems.join('\n'), re);
        }
        // A repro of another issue is not this issue's business.
        await writeFile(join(dir, 'repro', '70.1.json'), '{}');
        assert.equal((await evaluateGate(dir, { replays: { results: [entry()] } })).ok, true);
    }
    finally {
        await rm(join(dir, '..'), { recursive: true, force: true });
    }
});
test('--replays parsing and the replay results file', async () => {
    assert.equal(parseGateArgs(['--replays', 'r.json', 'd']).replays, 'r.json');
    assert.equal(parseGateArgs(['--replays=r.json']).replays, 'r.json');
    assert.equal(parseGateArgs(['--require-replays']).requireReplays, true);
    const dir = await mkdtemp(join(tmpdir(), 'okp-rep2-'));
    try {
        await writeFile(join(dir, 'ok.json'), JSON.stringify({ results: [entry()] }));
        await writeFile(join(dir, 'bad.json'), JSON.stringify({ results: [{ nope: 1 }] }));
        assert.equal((await readReplays(join(dir, 'ok.json'))).results.length, 1);
        await assert.rejects(readReplays(join(dir, 'bad.json')), /not a replay results file/);
        await assert.rejects(readReplays(join(dir, 'missing.json')), /Could not read replay results/);
    }
    finally {
        await rm(dir, { recursive: true, force: true });
    }
});
