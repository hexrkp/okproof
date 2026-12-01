// Research finding E-17 and B-09: dry run, read-only, N-of-M confirmation, concurrency, --check-links.
import { cleanEnv } from './helpers/clean-env.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Browser } from '../src/driver/index.js';
import { execute, isDestructiveName } from '../src/verify/actions.js';
import { mapLimit, parseConfirm, planVerify, replayOnly } from '../src/verify/run.js';
import { skip, startApp } from './verify-fixture.js';
const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
test('isDestructiveName: delete, remove, destroy, drop, pay, purchase, transfer, cancel subscription', () => {
    for (const n of ['Delete', 'Delete account', 'remove item', 'Destroy', 'Drop table', 'Pay now', 'Purchase', 'Transfer funds', 'Cancel subscription', 'cancel your plan', 'DELETE-ALL', 'Remove', 'Submit', 'Confirm', 'OK', 'Place order']) {
        assert.equal(isDestructiveName(n), true, n);
    }
    for (const n of ['Save', 'Cancel', 'Cancel editing', 'Payment history', 'Delivery', 'Dropdown menu', 'Transferable', 'Undelete', 'Submission history', '']) {
        assert.equal(isDestructiveName(n), false, n);
    }
});
test('parseConfirm and mapLimit', async () => {
    assert.deepEqual(parseConfirm('2of3'), { need: 2, of: 3 });
    assert.deepEqual(parseConfirm('1/1'), { need: 1, of: 1 });
    for (const bad of ['3of2', '0of1', 'x', '2', '10of10', ''])
        assert.throws(() => parseConfirm(bad), /--confirm/, bad);
    let live = 0;
    let peak = 0;
    const out = await mapLimit([1, 2, 3, 4, 5, 6], 2, async (n) => {
        live++;
        peak = Math.max(peak, live);
        await new Promise((r) => setTimeout(r, 10));
        live--;
        return n * 2;
    });
    assert.deepEqual(out, [2, 4, 6, 8, 10, 12], 'order is kept');
    assert.equal(peak, 2);
});
test('read-only: a click on a control named Delete is refused, Save is not', { skip, timeout: 60000 }, async () => {
    const server = createServer((_q, res) => {
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end(`<!doctype html><title>t</title><button onclick="document.getElementById('o').textContent='done'">Delete account</button><button onclick="document.getElementById('o').textContent='saved'">Save</button><p id="o"></p>`);
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const url = `http://127.0.0.1:${server.address().port}`;
    const browser = await Browser.launch();
    try {
        const page = await browser.newPage();
        await execute(page, { type: 'goto', url: '/' }, { baseUrl: url, resolveByLabel: true });
        const del = await execute(page, { type: 'click', role: 'button', name: 'Delete account', nth: 0 }, { baseUrl: url, resolveByLabel: true, readOnly: true });
        assert.equal(del.ran, false);
        assert.match(del.error ?? '', /read-only mode: refusing to click/);
        assert.equal(await page.evaluate("document.getElementById('o').textContent"), '', 'nothing was clicked');
        const save = await execute(page, { type: 'click', role: 'button', name: 'Save', nth: 0 }, { baseUrl: url, resolveByLabel: true, readOnly: true });
        assert.equal(save.ran, true);
        assert.equal(await page.evaluate("document.getElementById('o').textContent"), 'saved');
        const allowed = await execute(page, { type: 'click', role: 'button', name: 'Delete account', nth: 0 }, { baseUrl: url, resolveByLabel: true, readOnly: false });
        assert.equal(allowed.ran, true);
        assert.equal(await page.evaluate("document.getElementById('o').textContent"), 'done');
    }
    finally {
        await browser.close();
        await new Promise((r) => { server.closeAllConnections(); server.close(() => r()); });
    }
});
test('N-of-M: a bug that shows up once in three replays is not confirmed by 2of3', { skip, timeout: 120000 }, async () => {
    const app = await startApp({ persist: false });
    const root = await mkdtemp(join(tmpdir(), 'okp-conf-'));
    const dir = join(root, '.okproof');
    try {
        await mkdir(join(dir, 'repro'), { recursive: true });
        // /flaky says "loading" on the first request only, so only the first replay sees the "bug".
        const repro = { version: 1, criterionId: '1.1', baseUrl: app.url, actions: [{ type: 'goto', url: '/flaky' }, { type: 'assertText', text: 'ready', present: true }], violations: [{ title: 'not ready', expected: 'ready', actual: 'loading', assertIndex: 1 }], detectors: [] };
        await writeFile(join(dir, 'repro', '1.1.json'), JSON.stringify(repro));
        const r = await replayOnly({ dir, baseUrl: app.url, confirm: { need: 2, of: 3 } });
        assert.equal(r[0].reproduced, false);
        assert.ok(r[0].lines.some((l) => /reproduced in 1 of 3 replays \(needs 2\)/.test(l)), r[0].lines.join('|'));
    }
    finally {
        await app.close();
        await rm(root, { recursive: true, force: true });
    }
});
test('--dry-run lists the criteria and a token ceiling without a browser, a model or a key', async () => {
    const root = await mkdtemp(join(tmpdir(), 'okp-dry-'));
    try {
        const dir = join(root, '.okproof');
        await mkdir(dir);
        await writeFile(join(dir, '5.md'), '## #5 Demo\n- [ ] Notes are saved after a reload\n- [ ] The footer is blue\n');
        const lines = await planVerify({ dir, maxSteps: 15, budgetTokens: 20000, probes: true, confirm: { need: 1, of: 1 } });
        assert.match(lines.join('\n'), /dry run: 2 criteria/);
        assert.match(lines.join('\n'), /rough ceiling: 40000 model tokens/);
        const r = spawnSync(process.execPath, [cli, 'verify', '--dry-run', '--dir', dir, '--url', 'http://127.0.0.1:9'], { encoding: 'utf8', env: cleanEnv({ ANTHROPIC_API_KEY: '', OKPROOF_CHROME: '/nonexistent' }) });
        assert.equal(r.status, 0, r.stderr);
        assert.match(r.stdout, /No browser or model was started/);
        const bad = spawnSync(process.execPath, [cli, 'verify', '--confirm', '5of3', '--dir', dir, '--url', 'http://x'], { encoding: 'utf8', env: cleanEnv() });
        assert.equal(bad.status, 2);
        assert.match(bad.stderr, /--confirm/);
        const badC = spawnSync(process.execPath, [cli, 'verify', '--concurrency', '0', '--dir', dir, '--url', 'http://x'], { encoding: 'utf8', env: cleanEnv() });
        assert.equal(badC.status, 2);
        assert.match(badC.stderr, /--concurrency/);
    }
    finally {
        await rm(root, { recursive: true, force: true });
    }
});
