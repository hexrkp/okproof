// Replays with actor tags are origin-locked exactly like plain replays (fake pages: no browser, no network).
import test from 'node:test';
import assert from 'node:assert/strict';
import { replay } from '../src/verify/replay.js';
import { replayActorActions } from '../src/verify/sequences.js';
import { gotoOriginRefusal } from '../src/verify/safety.js';
const BASE = 'http://app.test:3000';
class FakePage {
    visited = [];
    async goto(url) { this.visited.push(url); }
    async url() { return this.visited[this.visited.length - 1] ?? BASE + '/'; }
    async evaluate(expression) {
        if (expression.includes('readyState'))
            return 'complete';
        if (expression.includes('innerText'))
            return 'hello';
        return [];
    }
    problems() { return { console: [], network: [] }; }
}
const pages = () => {
    const made = new Map();
    const pageFor = async (actor) => {
        const p = new FakePage();
        made.set(actor, p);
        return p;
    };
    return { made, pageFor };
};
test('actors: same-origin gotos (absolute and relative) run and are not marked refused', async () => {
    const { made, pageFor } = pages();
    const actions = [
        { type: 'goto', url: '/', actor: 'A' },
        { type: 'goto', url: `${BASE}/list?x=1`, actor: 'B' },
        { type: 'assertText', text: 'hello', present: true, actor: 'A' },
    ];
    const r = await replayActorActions(actions, BASE, pageFor);
    assert.equal(r.refusedOrigin, undefined);
    assert.equal(r.abortedAt, undefined);
    assert.equal(r.steps.length, 3);
    assert.deepEqual(made.get('A').visited, [`${BASE}/`]);
    assert.deepEqual(made.get('B').visited, [`${BASE}/list?x=1`]);
    assert.equal(r.assertionFailed.get(2), false);
});
test('actors: a cross-origin goto is refused, sets refusedOrigin, aborts the replay and never reaches a page', async () => {
    const { made, pageFor } = pages();
    const actions = [
        { type: 'goto', url: '/', actor: 'A' },
        { type: 'goto', url: 'https://evil.example/steal', actor: 'B' },
        { type: 'goto', url: '/later', actor: 'A' },
    ];
    const r = await replayActorActions(actions, BASE, pageFor);
    assert.equal(r.refusedOrigin, true);
    assert.equal(r.abortedAt, 1);
    assert.equal(r.steps.length, 2, 'nothing after the refused action runs');
    assert.equal(r.steps[1].ran, false);
    assert.equal(r.abortReason, `goto "https://evil.example/steal" refused: it leaves the app origin ${BASE}`);
    assert.equal(made.has('B'), false, 'no browser context was even opened for the refused actor');
    assert.deepEqual(made.get('A').visited, [`${BASE}/`]);
});
test('actors: file:, about:, javascript:, data:, userinfo and other-port URLs are refused', async () => {
    for (const url of ['file:///etc/passwd', 'about:blank', 'javascript:alert(1)', 'data:text/html,x', 'http://user:pw@app.test:3000/', 'http://app.test:3001/', 'https://app.test:3000/', '//evil.example/x', 'http://[::']) {
        const { made, pageFor } = pages();
        const r = await replayActorActions([{ type: 'goto', url }], BASE, pageFor);
        assert.equal(r.refusedOrigin, true, url);
        assert.equal(r.abortedAt, 0, url);
        assert.equal(made.size, 0, url);
    }
});
test('actors and plain replay refuse with the same text and the same flag', async () => {
    const url = 'http://other.test/';
    const a = await replayActorActions([{ type: 'goto', url }], BASE, pages().pageFor);
    const page = new FakePage();
    const b = await replay([{ type: 'goto', url }], page, { baseUrl: BASE });
    assert.equal(a.abortReason, b.abortReason);
    assert.equal(a.refusedOrigin, b.refusedOrigin);
    assert.equal(b.refusedOrigin, true);
    assert.equal(a.abortReason, gotoOriginRefusal(BASE, url));
    assert.deepEqual(page.visited, []);
});
test('gotoOriginRefusal: undefined for the app origin, text for anything else', () => {
    assert.equal(gotoOriginRefusal(BASE, '/x'), undefined);
    assert.equal(gotoOriginRefusal(BASE, `${BASE}/y#z`), undefined);
    assert.match(gotoOriginRefusal(BASE, 'file:///x'), /refused: it leaves the app origin/);
});
