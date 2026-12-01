// verifyWithProbes with --concurrency: same results, files and log as a serial
// run, each probe run once, the model made once, never more than the cap in flight.
// No browser: the probe and per-criterion steps are replaced through the `deps` hook,
// and a ScriptedModel answers for the model.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MAX_CONCURRENCY, clampConcurrency, mapLimit, verifyWithProbes } from '../src/verify/probe-run.js';
import { ScriptedModel } from '../src/verify/model.js';
const PROOF = `## #9 Notes
- [ ] A saved note is still there after reloading the page
- [ ] The page works on a mobile phone
- [ ] Admins can export users as CSV
- [ ] Saved settings persist after a refresh
- [ ] Everything is keyboard accessible
- [ ] Submitting the order form creates one order
- [ ] The page works on a phone
- [ ] Admins can import users from a file
`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function harness() {
    const probeCalls = [];
    let inFlight = 0;
    let peak = 0;
    const track = async (ms, fn) => {
        inFlight++;
        peak = Math.max(peak, inFlight);
        try {
            await sleep(ms);
            return fn();
        }
        finally {
            inFlight--;
        }
    };
    const runProbe = async (probe) => {
        probeCalls.push(probe.id);
        // Earlier probes are slower, so a parallel run finishes them out of order.
        return track(probe.id === 'persistence' ? 40 : probe.id === 'narrow-viewport' ? 25 : 5, () => ({
            id: probe.id,
            title: probe.title,
            applicable: true,
            actions: [],
            violations: [],
            screenshots: [],
            refuted: probe.id === 'persistence',
            findings: probe.id === 'persistence' ? [{ kind: 'violation', severity: 4, title: 'Saved data is lost after reload', detail: 'd', url: 'http://x/', step: 0, confirmed: true }] : [],
        }));
    };
    // The per-criterion model step: asks the shared ScriptedModel, so a wrong number of model calls throws.
    const verifyOne = async (c, o) => {
        const r = await track(10, () => o.model.next({ system: '', tools: [], messages: [] }));
        const call = r.toolCalls[0];
        return { criterionId: c.id, criterion: c.text, verdict: call.input.holds ? 'held' : 'refuted', outcome: 'concluded', summary: call.input.summary, findings: [], actions: [], screenshots: [], steps: 1, usage: r.usage ?? { input: 0, output: 0 } };
    };
    return { probeCalls, runProbe, verifyOne, peak: () => peak };
}
const steps = () => Array.from({ length: 20 }, () => ({ toolCalls: [{ name: 'conclude', input: { holds: true, summary: 'fine' } }] }));
async function run(concurrency) {
    const dir = await mkdtemp(join(tmpdir(), 'okproof-conc-'));
    try {
        await writeFile(join(dir, '9.md'), PROOF);
        const h = harness();
        const log = [];
        let modelMade = 0;
        const scripted = new ScriptedModel(steps());
        const out = await verifyWithProbes({
            mode: 'first',
            dir,
            baseUrl: 'http://app.test',
            concurrency,
            log: (l) => log.push(l),
            model: async () => {
                modelMade++;
                await sleep(15);
                return scripted;
            },
            deps: { runProbe: h.runProbe, verifyOne: h.verifyOne },
        });
        // Each run uses its own temp folder; blank its name so the runs can be compared.
        const same = (t) => t.replace(/okproof-conc-[A-Za-z0-9]+/g, 'DIR');
        const file = same(await readFile(join(dir, 'verify-9.json'), 'utf8'));
        return { out: JSON.parse(same(JSON.stringify(out))), log, file, modelMade, probeCalls: h.probeCalls, peak: h.peak(), modelCalls: scripted.requests.length };
    }
    finally {
        await rm(dir, { recursive: true, force: true });
    }
}
test('parallel and serial runs give the same results, stats, file and log', { timeout: 60000 }, async () => {
    const serial = await run(undefined);
    for (const n of [2, 4, 8]) {
        const par = await run(n);
        assert.deepEqual(par.out.runs[0].results, serial.out.runs[0].results, `concurrency ${n}`);
        assert.deepEqual(par.out.stats, serial.out.stats);
        assert.equal(par.file, serial.file);
        assert.deepEqual(par.log, serial.log, 'log lines come out in criterion order');
        assert.ok(par.peak >= 2 && par.peak <= n, `peak ${par.peak} with limit ${n}`);
        assert.equal(par.modelMade, 1, 'the model is made once');
        assert.equal(par.modelCalls, serial.modelCalls);
        assert.deepEqual([...par.probeCalls].sort(), [...serial.probeCalls].sort());
    }
    assert.equal(serial.peak, 1);
    assert.equal(serial.modelMade, 1);
    assert.deepEqual(serial.out.runs[0].results.map((r) => r.criterionId), ['9.1', '9.2', '9.3', '9.4', '9.5', '9.6', '9.7', '9.8']);
});
test('each probe runs once even when several criteria share it', { timeout: 60000 }, async () => {
    const r = await run(8);
    assert.deepEqual([...r.probeCalls].sort(), ['double-submit', 'hostile-input', 'keyboard', 'narrow-viewport', 'persistence']);
    // 9.1 and 9.4 share the persistence probe, which refutes both with no model.
    const verdicts = Object.fromEntries(r.out.runs[0].results.map((x) => [x.criterionId, x.outcome]));
    assert.equal(verdicts['9.1'], 'probes');
    assert.equal(verdicts['9.4'], 'probes');
    assert.equal(r.out.stats.refutedByProbes, 2);
    assert.equal(r.out.stats.modelUsed, 6);
    assert.equal(r.modelCalls, 6);
});
test('probes-only never makes a model, in parallel either', { timeout: 60000 }, async () => {
    const dir = await mkdtemp(join(tmpdir(), 'okproof-conc-'));
    try {
        await writeFile(join(dir, '9.md'), PROOF);
        const h = harness();
        const out = await verifyWithProbes({
            mode: 'only',
            dir,
            baseUrl: 'http://app.test',
            concurrency: 4,
            model: () => {
                throw new Error('must not be built');
            },
            deps: { runProbe: h.runProbe },
        });
        assert.equal(out.modelError, undefined);
        assert.equal(out.stats.modelUsed, 0);
        assert.equal(out.stats.criteria, 8);
    }
    finally {
        await rm(dir, { recursive: true, force: true });
    }
});
test('a model that cannot be made is reported once and every criterion that needed it says why', { timeout: 60000 }, async () => {
    const dir = await mkdtemp(join(tmpdir(), 'okproof-conc-'));
    try {
        await writeFile(join(dir, '9.md'), PROOF);
        const h = harness();
        let made = 0;
        const out = await verifyWithProbes({
            mode: 'first',
            dir,
            baseUrl: 'http://app.test',
            concurrency: 8,
            model: () => {
                made++;
                throw new Error('no key configured');
            },
            deps: { runProbe: h.runProbe },
        });
        assert.equal(made, 1);
        assert.equal(out.modelError, 'no key configured');
        assert.equal(out.runs[0].results.filter((r) => r.outcome === 'no-model').length, 6);
    }
    finally {
        await rm(dir, { recursive: true, force: true });
    }
});
test('mapLimit: order kept, cap enforced at 8, first failure rethrown', async () => {
    assert.equal(MAX_CONCURRENCY, 8);
    assert.equal(clampConcurrency(100), 8);
    assert.equal(clampConcurrency(0), 1);
    assert.equal(clampConcurrency(2.9), 2);
    assert.equal(clampConcurrency(undefined), 1);
    assert.equal(clampConcurrency(Number.NaN), 1);
    let live = 0;
    let peak = 0;
    const items = Array.from({ length: 30 }, (_, i) => i);
    const out = await mapLimit(items, 100, async (n) => {
        live++;
        peak = Math.max(peak, live);
        await sleep(30 - n);
        live--;
        return n * 2;
    });
    assert.deepEqual(out, items.map((n) => n * 2));
    assert.equal(peak, 8);
    await assert.rejects(mapLimit([1, 2, 3, 4], 2, async (n) => {
        if (n === 2)
            throw new Error('boom');
        await sleep(5);
        return n;
    }), /boom/);
    assert.deepEqual(await mapLimit([], 4, async () => 1), []);
});
