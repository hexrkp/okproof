import test from 'node:test';
import assert from 'node:assert/strict';
import { Browser, type Page } from '../src/driver/index.js';
import {
  Detectors,
  brokenLinkFindings,
  overflowFinding,
  problemFindings,
  snapshotFindings,
} from '../src/verify/detectors.js';
import { execute, isDestructiveName, parseSnapshotRefs } from '../src/verify/actions.js';
import { skip } from './verify-fixture.js';

const ctx = { url: 'http://x.test/', step: 3 };

test('problemFindings classifies and skips noise', () => {
  const found = problemFindings(
    {
      console: ['warning: ignore me', 'error: boom', 'exception: TypeError: x is undefined\n at foo', 'log error: Failed to load resource: 404'],
      network: ['404 http://x.test/api', '503 http://x.test/other', 'http://x.test/dead net::ERR_FAILED', '404 http://x.test/favicon.ico'],
    },
    { console: 0, network: 0 },
    ctx,
  );
  assert.deepEqual(
    found.map((f) => [f.kind, f.severity]),
    [['console-error', 3], ['page-exception', 4], ['http-error', 3], ['http-error', 4], ['request-failed', 3]],
  );
  assert.match(found[1]!.title, /TypeError: x is undefined/);
});

test('problemFindings only reports what is past the cursor and ignores network while offline', () => {
  const problems = { console: ['error: old', 'error: new'], network: ['500 http://x.test/a'] };
  assert.deepEqual(problemFindings(problems, { console: 1, network: 1 }, ctx).map((f) => f.title), ['Console error: new']);
  assert.deepEqual(problemFindings(problems, { console: 2, network: 0 }, { ...ctx, offline: true }), []);
});

test('snapshotFindings flags interactive elements with no name', () => {
  const text = [
    '- heading "Hi" [level=1]',
    '- button [ref=e1]',
    '- button [ref=e2]',
    '- button "Save" [ref=e3]',
    '- textbox [ref=e4] [required]',
  ].join('\n');
  const found = snapshotFindings(text, ctx);
  assert.deepEqual(found.map((f) => f.title), ['Unnamed button', 'Unnamed textbox']);
  assert.match(found[0]!.detail, /2 button elements have no accessible name/);
});

test('parseSnapshotRefs numbers duplicates and decodes names', () => {
  const refs = parseSnapshotRefs('- button "Save" [ref=e1]\n- link "A \\"q\\"" [ref=e2]\n  - button "Save" [ref=e3] [disabled]\n- button [ref=e4]');
  assert.deepEqual(refs.map((r) => [r.ref, r.role, r.name, r.nth]), [
    ['e1', 'button', 'Save', 0],
    ['e2', 'link', 'A "q"', 0],
    ['e3', 'button', 'Save', 1],
    ['e4', 'button', '', 0],
  ]);
});

test('overflowFinding allows a 1px rounding error', () => {
  assert.equal(overflowFinding({ scrollWidth: 801, innerWidth: 800 }, ctx), undefined);
  const f = overflowFinding({ scrollWidth: 2000, innerWidth: 375 }, ctx);
  assert.equal(f?.kind, 'horizontal-overflow');
  assert.match(f!.title, /375px/);
});

test('brokenLinkFindings checks same-origin links only, falls back to GET, and caps', async () => {
  const calls: string[] = [];
  const fakeFetch = async (url: string, init: { method: string }): Promise<{ status: number }> => {
    calls.push(`${init.method} ${url}`);
    if (url.endsWith('/gone')) return { status: 404 };
    if (url.endsWith('/head-405')) return { status: init.method === 'HEAD' ? 405 : 200 };
    return { status: 200 };
  };
  const links = ['http://x.test/gone', 'http://x.test/head-405', 'http://x.test/ok#frag', 'http://other.test/never', 'http://x.test/'];
  const found = await brokenLinkFindings(links, 'http://x.test', ctx, { fetch: fakeFetch });
  assert.deepEqual(found.map((f) => f.title), ['Broken link: /gone']);
  assert.ok(calls.includes('GET http://x.test/head-405'));
  assert.ok(!calls.some((c) => c.includes('other.test')));
  assert.ok(!calls.some((c) => c.endsWith('x.test/')), 'the current page is not rechecked');

  const many = Array.from({ length: 50 }, (_, i) => `http://x.test/p${i}`);
  calls.length = 0;
  await brokenLinkFindings(many, 'http://x.test', ctx, { fetch: fakeFetch });
  assert.equal(calls.length, 20);
});

const page = `<!doctype html><title>Buggy</title><body style="margin:0">
<h1>Buggy page</h1>
<button></button>
<div style="width:2000px;height:10px;background:red"></div>
<script>console.error('detector boom');</script></body>`;

test('live detectors find console error, unnamed control and overflow, then dedupe', { skip, timeout: 60000 }, async () => {
  const browser = await Browser.launch();
  try {
    const p = await browser.newPage();
    await p.goto('data:text/html;charset=utf-8,' + encodeURIComponent(page));
    const detectors = new Detectors(p, { baseUrl: 'http://127.0.0.1:1' });
    const found = await detectors.run(0);
    const kinds = found.map((f) => f.kind).sort();
    assert.deepEqual(kinds, ['console-error', 'horizontal-overflow', 'unnamed-control'], JSON.stringify(found));
    assert.match(found.find((f) => f.kind === 'console-error')!.title, /detector boom/);
    assert.deepEqual(await detectors.run(1), [], 'a second run adds nothing');
  } finally {
    await browser.close();
  }
});

// ---- hardening: link-check origin scope, redirects and read-only mode ----

type FakeRes = { status: number; headers?: { get(n: string): string | null } };
const redirectTo = (location: string): FakeRes => ({ status: 302, headers: { get: (n) => (n.toLowerCase() === 'location' ? location : null) } });

test('brokenLinkFindings never fetches look-alike origins, userinfo or other ports', async () => {
  const calls: string[] = [];
  const fakeFetch = async (url: string): Promise<FakeRes> => {
    calls.push(url);
    return { status: 200 };
  };
  const links = [
    'http://x.test.evil.test/a',
    'http://x.test@evil.test/a',
    'http://user:pw@x.test/a',
    'http://x.test:81/a',
    'https://x.test/a',
    'not a url',
    'http://x.test/same',
  ];
  await brokenLinkFindings(links, 'http://x.test', ctx, { fetch: fakeFetch, readOnly: false });
  assert.deepEqual(calls, ['http://x.test/same']);
});

test('brokenLinkFindings does not follow a cross-origin redirect, and passes redirect: manual', async () => {
  const seen: { url: string; redirect?: string; method: string }[] = [];
  const fakeFetch = async (url: string, init: { method: string; redirect?: 'manual' | 'follow' }): Promise<FakeRes> => {
    seen.push({ url, redirect: init.redirect, method: init.method });
    if (url.endsWith('/out')) return redirectTo('http://evil.test/landing');
    if (url.endsWith('/in')) return redirectTo('/final');
    if (url.endsWith('/final')) return { status: 404 };
    return { status: 200 };
  };
  const found = await brokenLinkFindings(['http://x.test/out', 'http://x.test/in'], 'http://x.test', ctx, { fetch: fakeFetch, readOnly: false });
  assert.ok(!seen.some((s) => s.url.includes('evil.test')), 'a cross-origin Location is never fetched');
  assert.ok(seen.every((s) => s.redirect === 'manual'));
  assert.deepEqual(found.map((f) => f.title), ['Broken link: /in'], 'a same-origin redirect is followed and its target checked; the cross-origin one is skipped, not reported');
});

test('brokenLinkFindings stops a same-origin redirect loop', async () => {
  let n = 0;
  const fakeFetch = async (): Promise<FakeRes> => {
    n++;
    return redirectTo('/loop');
  };
  const found = await brokenLinkFindings(['http://x.test/loop'], 'http://x.test', ctx, { fetch: fakeFetch, readOnly: false });
  assert.equal(found.length, 0);
  assert.ok(n <= 5);
});

test('brokenLinkFindings in read-only mode uses HEAD only and skips state-changing paths', async () => {
  const calls: string[] = [];
  const fakeFetch = async (url: string, init: { method: string }): Promise<FakeRes> => {
    calls.push(`${init.method} ${url}`);
    return { status: url.endsWith('/head-405') ? 405 : 200 };
  };
  const links = ['http://x.test/logout', 'http://x.test/a/Delete/3', 'http://x.test/remove?id=1', 'http://x.test/unsubscribe', 'http://x.test/cancel', 'http://x.test/head-405', 'http://x.test/fine'];
  const found = await brokenLinkFindings(links, 'http://x.test', ctx, { fetch: fakeFetch, readOnly: true });
  assert.deepEqual(calls, ['HEAD http://x.test/head-405', 'HEAD http://x.test/fine']);
  assert.equal(found.length, 0, 'a 405 to HEAD is not reported as broken when GET is not allowed');
});

test('isDestructiveName covers confirm, yes, ok, place order, checkout, submit and the older words', () => {
  for (const n of ['Confirm', 'Yes, delete it', 'OK', 'Place order', 'Checkout now', 'Submit', 'Pay $5', 'Remove item', 'Delete account', 'Cancel subscription']) {
    assert.equal(isDestructiveName(n), true, n);
  }
  for (const n of ['Cancel', 'Next', 'Settings', 'Okay then', 'Place', 'Order history', 'Yesterday', 'Look']) {
    assert.equal(isDestructiveName(n), false, n);
  }
});

function fakePage(o: { url: () => string; inForm?: boolean; onPress?: () => void; onClick?: () => void }): Page {
  return {
    url: async () => o.url(),
    evaluate: async (expr: string) => (expr === 'document.readyState' ? 'complete' : o.inForm ?? false),
    press: async () => o.onPress?.(),
    click: async () => o.onClick?.(),
    snapshot: async () => ({ text: '' }),
  } as unknown as Page;
}

test('read-only execute refuses Enter inside a form but allows it outside, and refuses typed newlines', async () => {
  let pressed = 0;
  const ctx2 = { baseUrl: 'http://x.test/', resolveByLabel: false, readOnly: true };
  const inForm = fakePage({ url: () => 'http://x.test/', inForm: true, onPress: () => void pressed++ });
  const r = await execute(inForm, { type: 'press', key: 'Enter' }, ctx2);
  assert.equal(r.ran, false);
  assert.match(r.error!, /read-only/);
  assert.equal(pressed, 0);
  const tab = await execute(inForm, { type: 'press', key: 'Escape' }, ctx2);
  assert.equal(tab.ran, true);
  const outside = fakePage({ url: () => 'http://x.test/', inForm: false, onPress: () => void pressed++ });
  assert.equal((await execute(outside, { type: 'press', key: 'Enter' }, ctx2)).ran, true);
  const typed = await execute(outside, { type: 'type', role: 'textbox', name: 'q', nth: 0, ref: 'e1', text: 'a' + String.fromCharCode(10) }, ctx2);
  assert.equal(typed.ran, false);
  assert.match(typed.error!, /newline/);
});

test('execute stops when a click leaves the app origin, unless external navigation is allowed', async () => {
  let at = 'http://x.test/';
  const p = fakePage({ url: () => at, onClick: () => { at = 'http://evil.test/'; } });
  const click = { type: 'click' as const, role: 'link', name: 'Go', nth: 0, ref: 'e1' };
  const ctx3 = { baseUrl: 'http://x.test/', resolveByLabel: false, readOnly: false };
  const r = await execute(p, click, ctx3);
  assert.equal(r.ran, false);
  assert.equal(r.refusedOrigin, true);
  const next = await execute(p, click, ctx3);
  assert.equal(next.refusedOrigin, true, 'later actions on the external page are refused too');
  at = 'http://x.test/';
  const allowed = await execute(p, click, { ...ctx3, allowExternalNavigation: true });
  assert.equal(allowed.ran, true);
});

test('execute rejects a setViewport outside 200..4000', async () => {
  const p = {} as Page;
  const c = { baseUrl: 'http://x.test/', resolveByLabel: true };
  for (const [w, h] of [[10, 800], [800, 99999], [Number.NaN, 800], [-5, 800]]) {
    const r = await execute(p, { type: 'setViewport', width: w!, height: h! }, c);
    assert.equal(r.ran, false);
    assert.match(r.error!, /200\.\.4000/);
  }
});
