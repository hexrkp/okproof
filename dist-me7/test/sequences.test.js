// Proof-first release, item 3: sequence checks (n-records, two-actors, in-app-navigation).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { matchProbes, probeById, runProbe, PROBES } from '../src/verify/probes.js';
import { SEQUENCES, hasActors, matchSequences, runTwoActors, sequenceById, wantsIsolation } from '../src/verify/sequences.js';
import { verifyWithProbes } from '../src/verify/probe-run.js';
import { replayOnly } from '../src/verify/run.js';
import { newBrowserContext } from '../src/driver/contexts.js';
import { Browser } from '../src/driver/index.js';
import { startProbeApp } from './probe-fixture.js';
import { skip } from './verify-fixture.js';
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/** A notes app, classic form posts. `kind` switches on one stateful bug (or none), and can change at runtime. */
async function startSeqApp(initial) {
    const app = { kind: initial, nextId: 1, lastId: 0, lastText: '' };
    const shared = [];
    const sessions = new Map();
    const server = createServer((req, res) => {
        if (req.url === '/favicon.ico') {
            res.writeHead(204);
            res.end();
            return;
        }
        const cookie = /sid=(\w+)/.exec(req.headers.cookie ?? '')?.[1];
        const sid = cookie ?? Math.random().toString(36).slice(2);
        const headers = cookie ? {} : { 'set-cookie': `sid=${sid}; Path=/` };
        const mine = () => {
            if (app.kind === 'per-session' || app.kind === 'leak-prefill') {
                if (!sessions.has(sid))
                    sessions.set(sid, []);
                return sessions.get(sid);
            }
            return shared;
        };
        if (req.url === '/add' && req.method === 'POST') {
            let body = '';
            req.on('data', (d) => (body += d));
            req.on('end', () => {
                const p = new URLSearchParams(body);
                const text = p.get('note') ?? '';
                const list = mine();
                if (app.kind === 'single-slot')
                    list.splice(0, list.length);
                const stale = Number(p.get('id') ?? 0);
                const hit = app.kind === 'overwrite' && stale ? list.find((i) => i.id === stale) : undefined;
                if (hit)
                    hit.text = text;
                else {
                    app.lastId = app.nextId++;
                    list.push({ id: app.lastId, text });
                }
                app.lastText = text;
                res.writeHead(303, { ...headers, location: '/' });
                res.end();
            });
            return;
        }
        res.writeHead(200, { ...headers, 'content-type': 'text/html' });
        const prefill = app.kind === 'leak-prefill' ? esc(app.lastText) : '';
        const hidden = app.kind === 'overwrite' && app.lastId ? `<input type="hidden" name="id" value="${app.lastId}">` : '';
        res.end(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Notes</title></head><body>
<h1>Notes</h1><form method="post" action="/add">${hidden}<label>Note <input name="note" autocomplete="off" value="${prefill}"></label> <button type="submit">Save</button></form>
<ul>${mine().map((i) => `<li>${esc(i.text)}</li>`).join('')}</ul></body></html>`);
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    return {
        url: `http://127.0.0.1:${server.address().port}`,
        get kind() { return app.kind; },
        set kind(k) { app.kind = k; },
        close: () => new Promise((r) => { server.closeAllConnections(); server.close(() => r()); }),
    };
}
// ---------------------------------------------------------------- matching and registry
test('sequences have their own registry and keywords; the 7 probes and their matching are untouched', () => {
    assert.equal(PROBES.length, 7);
    assert.deepEqual(SEQUENCES.map((p) => p.id), ['n-records', 'in-app-navigation']);
    assert.equal(sequenceById('n-records')?.id, 'n-records');
    assert.equal(probeById('n-records'), undefined);
    assert.deepEqual(matchSequences('The second record does not overwrite the first'), ['n-records']);
    assert.deepEqual(matchSequences('Two users can edit at the same time without leaks'), ['two-actors']);
    assert.ok(matchSequences('Another user never sees my drafts').includes('two-actors'));
    assert.ok(matchSequences('Each session is isolated').includes('two-actors'));
    assert.deepEqual(matchSequences('Dates are formatted as ISO 8601'), []);
    assert.equal(wantsIsolation('Sessions are isolated from each other'), true);
    assert.equal(wantsIsolation('Notes are shared by the whole team'), false);
    assert.deepEqual(matchProbes('The second record does not overwrite the first').map((p) => p.id), [], 'sequence words do not leak into probe matching');
});
// ---------------------------------------------------------------- contexts
test('browser contexts are isolated: a cookie set in one is not seen in another', { skip, timeout: 120000 }, async () => {
    const app = await startSeqApp('per-session');
    const browser = await Browser.launch({});
    try {
        const a = await newBrowserContext(browser);
        const b = await newBrowserContext(browser);
        const pa = await a.newPage();
        const pb = await b.newPage();
        await pa.goto(`${app.url}/`);
        await pb.goto(`${app.url}/`);
        const ca = await pa.evaluate('document.cookie');
        const cb = await pb.evaluate('document.cookie');
        assert.match(ca, /sid=/);
        assert.match(cb, /sid=/);
        assert.notEqual(ca, cb);
        await a.dispose();
        await b.dispose();
    }
    finally {
        await browser.close();
        await app.close();
    }
});
// ---------------------------------------------------------------- n-records
test('n-records catches a second record overwriting the first through stale form state (replay-confirmed)', { skip, timeout: 240000 }, async () => {
    const app = await startSeqApp('overwrite');
    try {
        const r = await runProbe(sequenceById('n-records'), { baseUrl: app.url });
        assert.equal(r.error, undefined);
        assert.equal(r.refuted, true, JSON.stringify(r.findings));
        const hit = r.findings.find((f) => /overwrites or removes an earlier one/.test(f.title));
        assert.ok(hit, r.findings.map((f) => f.title).join(' | '));
        assert.equal(hit.confirmed, true);
    }
    finally {
        await app.close();
    }
});
for (const kind of ['clean-shared', 'per-session']) {
    test(`n-records is silent on a clean ${kind} app`, { skip, timeout: 240000 }, async () => {
        const app = await startSeqApp(kind);
        try {
            const r = await runProbe(sequenceById('n-records'), { baseUrl: app.url });
            assert.equal(r.error, undefined);
            assert.equal(r.applicable, true, r.note);
            assert.deepEqual(r.findings, []);
            assert.equal(r.refuted, false);
        }
        finally {
            await app.close();
        }
    });
}
// ---------------------------------------------------------------- two-actors
test('two-actors catches one visitor losing data when another acts (single shared slot)', { skip, timeout: 240000 }, async () => {
    const app = await startSeqApp('single-slot');
    try {
        const r = await runTwoActors({ baseUrl: app.url });
        assert.equal(r.error, undefined);
        assert.equal(r.refuted, true, JSON.stringify(r.findings));
        const hit = r.findings.find((f) => /data is lost when another visitor acts/.test(f.title));
        assert.ok(hit, r.findings.map((f) => f.title).join(' | '));
        assert.equal(hit.confirmed, true, 'replayed in fresh contexts');
        assert.equal(hasActors(r.actions), true);
        assert.deepEqual([...new Set(r.actions.map((a) => a.actor))].sort(), ['A', 'B']);
    }
    finally {
        await app.close();
    }
});
test('two-actors catches another visitor\'s input prefilled into your form (shared state leak)', { skip, timeout: 240000 }, async () => {
    const app = await startSeqApp('leak-prefill');
    try {
        const r = await runTwoActors({ baseUrl: app.url });
        assert.equal(r.refuted, true, JSON.stringify(r.findings));
        const hit = r.findings.find((f) => /entered values appear for another visitor/.test(f.title));
        assert.ok(hit, r.findings.map((f) => f.title).join(' | '));
        assert.equal(hit.confirmed, true);
    }
    finally {
        await app.close();
    }
});
test('two-actors is silent on clean apps; seeing a shared list is a finding only when isolation is asked for', { skip, timeout: 360000 }, async () => {
    const shared = await startSeqApp('clean-shared');
    const iso = await startSeqApp('per-session');
    try {
        const a = await runTwoActors({ baseUrl: shared.url });
        assert.equal(a.error, undefined);
        assert.equal(a.applicable, true, a.note);
        assert.deepEqual(a.findings, [], 'a shared list legitimately shows both visitors\' records');
        const b = await runTwoActors({ baseUrl: iso.url, isolated: true });
        assert.deepEqual(b.findings, []);
        const c = await runTwoActors({ baseUrl: shared.url, isolated: true });
        assert.equal(c.refuted, true);
        assert.ok(c.findings.some((f) => /records are visible in an isolated session/.test(f.title) && f.confirmed));
    }
    finally {
        await shared.close();
        await iso.close();
    }
});
// ---------------------------------------------------------------- in-app navigation
test('in-app-navigation: a clicked page that differs from the fresh load is flagged; a clean app is not', { skip, timeout: 300000 }, async () => {
    const bad = await startProbeApp({ backBug: true });
    const good = await startProbeApp();
    try {
        const r = await runProbe(sequenceById('in-app-navigation'), { baseUrl: bad.url });
        assert.equal(r.refuted, true, JSON.stringify(r.findings) + r.note);
        assert.ok(r.findings.some((f) => /different heading/.test(f.title) && f.confirmed));
        const c = await runProbe(sequenceById('in-app-navigation'), { baseUrl: good.url });
        assert.deepEqual(c.findings, []);
    }
    finally {
        await bad.close();
        await good.close();
    }
});
// ---------------------------------------------------------------- through verify and replay-only
test('verify runs sequences for matching criteria, saves an actor-tagged repro, and replay-only follows the fix', { skip, timeout: 420000 }, async () => {
    const app = await startSeqApp('single-slot');
    const dir = await mkdtemp(join(tmpdir(), 'okproof-seq-'));
    await writeFile(join(dir, '1.md'), '## #1 Notes\n- [ ] Two users can add notes at the same time without losing each other\'s data\n- [ ] The footer shows the company name\n');
    try {
        const off = await verifyWithProbes({ mode: 'only', dir, baseUrl: app.url, maxSteps: 3 });
        assert.equal(off.runs[0].results[0].verdict, 'inconclusive', 'sequences are off unless asked for');
        const on = await verifyWithProbes({ mode: 'only', dir, baseUrl: app.url, maxSteps: 3, sequences: true });
        const r = on.runs[0].results[0];
        assert.equal(r.verdict, 'refuted');
        assert.equal(r.outcome, 'probes');
        assert.equal(on.runs[0].results[1].verdict, 'inconclusive');
        const repro = JSON.parse(await readFile(r.repro, 'utf8'));
        assert.equal(hasActors(repro.actions), true);
        const still = await replayOnly({ dir, baseUrl: app.url });
        assert.equal(still[0].reproduced, true, still[0].lines.join('\n'));
        app.kind = 'clean-shared';
        const fixed = await replayOnly({ dir, baseUrl: app.url });
        assert.equal(fixed[0].reproduced, false, fixed[0].lines.join('\n'));
    }
    finally {
        await app.close();
    }
});
