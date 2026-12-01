// Pure unit tests for the verify hardening helpers (no browser, no network).
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyVerifyFile } from '../src/verify/ledger.js';
import { renderLedgerMarkdown, type Ledger } from '../src/ledger.js';
import type { VerifyFile } from '../src/verify/types.js';
import { Cdp, CdpError, withTimeout } from '../src/driver/cdp.js';
import { MAX_PROBLEM_ENTRIES, pushCapped } from '../src/driver/page.js';
import {
  baseUrlWarning,
  budgetWouldBeExceeded,
  collectHeaders,
  deadlineExceeded,
  oneLine,
  parseTimeoutSeconds,
  sameIdentityWarning,
  isPrivateHost,
  gotoOriginRefusal,
  isSameOriginNavigation,
  isSameOriginUrl,
  isStateChangingPath,
  parseBudgetTokens,
  parseMaxSteps,
  sanitizeBaseUrl,
  validateBaseUrl,
  viewportInRange,
} from '../src/verify/safety.js';

test('isSameOriginUrl and isSameOriginNavigation compare parsed origins', () => {
  assert.equal(isSameOriginUrl('http://x.test/a?b=1', 'http://x.test'), true);
  for (const bad of ['http://x.test.evil.test/', 'http://x.test@evil.test/', 'http://u:p@x.test/', 'http://x.test:81/', 'https://x.test/', 'nope']) {
    assert.equal(isSameOriginUrl(bad, 'http://x.test'), false, bad);
  }
  assert.equal(isSameOriginNavigation('http://x.test', '/settings'), true);
  assert.equal(isSameOriginNavigation('http://x.test', 'http://x.test/a'), true);
  assert.equal(isSameOriginNavigation('http://x.test', 'http://evil.test/'), false);
  assert.equal(isSameOriginNavigation('http://x.test', 'http://x.test.evil.test/'), false);
  assert.equal(isSameOriginNavigation('http://x.test', 'javascript:alert(1)'), false);
});

test('isStateChangingPath', () => {
  for (const p of ['/logout', '/a/DELETE/1', '/remove', '/unsubscribe', '/cancel']) assert.equal(isStateChangingPath(p), true, p);
  for (const p of ['/', '/about', '/settings/profile']) assert.equal(isStateChangingPath(p), false, p);
});

test('isPrivateHost', () => {
  for (const h of ['localhost', 'app.localhost', '127.0.0.1', '127.9.9.9', '169.254.169.254', '10.1.2.3', '172.16.0.1', '172.31.255.1', '192.168.1.1', '[::1]', '[fe80::1]', '[fd00::1]', '[::ffff:7f00:1]', '0.0.0.0']) {
    assert.equal(isPrivateHost(h), true, h);
  }
  for (const h of ['example.com', '8.8.8.8', '172.32.0.1', '172.15.0.1', '192.169.0.1', 'intranet', '[2001:db8::1]']) {
    assert.equal(isPrivateHost(h), false, h);
  }
  assert.equal(isPrivateHost(new URL('http://2130706433/').hostname), true, 'decimal IPv4 is normalised by URL');
});

test('validateBaseUrl: http(s) only, and repro-sourced private hosts need --url', () => {
  assert.throws(() => validateBaseUrl('file:///tmp/'), /http: or https:/);
  assert.throws(() => validateBaseUrl('javascript:1'), /http: or https:/);
  assert.throws(() => validateBaseUrl('not a url'), /not a valid URL/);
  assert.throws(() => validateBaseUrl('http://169.254.169.254/', { fromRepro: true }), /--url/);
  assert.throws(() => validateBaseUrl('http://localhost:3000', { fromRepro: true }), /repro file/);
  assert.throws(() => validateBaseUrl('http://[::1]:3000', { fromRepro: true }), /repro file/);
  assert.doesNotThrow(() => validateBaseUrl('http://169.254.169.254/'), 'explicit --url may be a private host');
  assert.doesNotThrow(() => validateBaseUrl('http://localhost:3000'));
  assert.doesNotThrow(() => validateBaseUrl('https://app.example.com/', { fromRepro: true }));
});

test('sanitizeBaseUrl strips query, fragment and userinfo and baseUrlWarning flags secrets', () => {
  assert.deepEqual(sanitizeBaseUrl('https://user:pw@app.example.com/base/?token=abc#x'), {
    stored: 'https://app.example.com/base/',
    stripped: ['userinfo', 'query string', 'fragment'],
  });
  assert.deepEqual(sanitizeBaseUrl('http://localhost:3000'), { stored: 'http://localhost:3000/', stripped: [] });
  assert.equal(sanitizeBaseUrl('not a url').stored, 'not a url');
  assert.match(baseUrlWarning('http://x.test/?t=1')!, /query string/);
  assert.match(baseUrlWarning('http://u:p@x.test/')!, /userinfo/);
  assert.equal(baseUrlWarning('http://x.test/#frag'), undefined);
  assert.equal(baseUrlWarning('http://x.test/'), undefined);
  assert.ok(!sanitizeBaseUrl('https://user:secret@x.test/?k=secret').stored.includes('secret'));
});

test('parseMaxSteps accepts 1..200 whole numbers only', () => {
  assert.equal(parseMaxSteps(undefined), 15);
  assert.equal(parseMaxSteps('1'), 1);
  assert.equal(parseMaxSteps('200'), 200);
  for (const bad of ['0', '201', '-1', '1.5', 'NaN', 'Infinity', '1e2', '', ' ', 'abc', '0x10', '99999999999']) {
    assert.throws(() => parseMaxSteps(bad), /--max-steps/, JSON.stringify(bad));
  }
});

test('parseBudgetTokens accepts non-negative whole numbers only', () => {
  assert.equal(parseBudgetTokens(undefined), undefined);
  assert.equal(parseBudgetTokens(undefined, 5), 5);
  assert.equal(parseBudgetTokens('0'), 0);
  assert.equal(parseBudgetTokens('20000'), 20000);
  for (const bad of ['-1', '1.5', 'NaN', 'Infinity', '', '1e3', 'x']) {
    assert.throws(() => parseBudgetTokens(bad), /--budget-tokens/, JSON.stringify(bad));
  }
});

test('budgetWouldBeExceeded looks ahead using the last call', () => {
  assert.equal(budgetWouldBeExceeded(100, 50, 0), false, '0 means no limit');
  assert.equal(budgetWouldBeExceeded(0, 0, 1000), false);
  assert.equal(budgetWouldBeExceeded(900, 200, 1000), true);
  assert.equal(budgetWouldBeExceeded(900, 100, 1000), false);
});

test('viewportInRange', () => {
  assert.equal(viewportInRange(200, 4000), true);
  assert.equal(viewportInRange(375, 812), true);
  for (const [w, h] of [[199, 800], [800, 4001], [Number.NaN, 800], [Infinity, 800]]) assert.equal(viewportInRange(w, h), false);
  assert.equal(viewportInRange('800', 800), false);
});

test('pushCapped keeps the first entries and reports drops', () => {
  const log: string[] = [];
  let dropped = 0;
  for (let i = 0; i < MAX_PROBLEM_ENTRIES + 25; i++) if (!pushCapped(log, `e${i}`)) dropped++;
  assert.equal(log.length, MAX_PROBLEM_ENTRIES);
  assert.equal(dropped, 25);
  assert.equal(log[0], 'e0');
  const small: string[] = [];
  assert.equal(pushCapped(small, 'a', 1), true);
  assert.equal(pushCapped(small, 'b', 1), false);
});

test('withTimeout rejects a hung promise and passes through a settled one', async () => {
  await assert.rejects(withTimeout(new Promise(() => undefined), 1000, 'Runtime.evaluate'), (e: Error) => e instanceof CdpError && /Runtime\.evaluate/.test(e.message));
  assert.equal(await withTimeout(Promise.resolve(7), 1500, 'x'), 7);
  await assert.rejects(withTimeout(Promise.reject(new Error('boom')), 1500, 'x'), /boom/);
});

class FakeSocket {
  sent: string[] = [];
  private readonly handlers = new Map<string, ((ev: any) => void)[]>();
  addEventListener(type: string, fn: (ev: any) => void): void {
    this.handlers.set(type, [...(this.handlers.get(type) ?? []), fn]);
  }
  send(data: string): void {
    this.sent.push(data);
  }
  close(): void {
    for (const f of this.handlers.get('close') ?? []) f({});
  }
  emit(type: string, data: unknown): void {
    for (const f of this.handlers.get(type) ?? []) f({ data });
  }
}

test('Cdp.send rejects when the renderer never answers, and still resolves a prompt answer', async () => {
  const ws = new FakeSocket();
  const cdp = Cdp.fromWebSocket(ws as unknown as WebSocket, { callTimeoutMs: 1000 });
  await assert.rejects(cdp.send('Runtime.evaluate', { expression: '1' }), (e: Error) => e instanceof CdpError && /no response within 1000ms/.test(e.message));
  const ok = cdp.send<{ ok: boolean }>('Page.enable');
  const id = (JSON.parse(ws.sent[1]!) as { id: number }).id;
  ws.emit('message', JSON.stringify({ id, result: { ok: true } }));
  assert.deepEqual(await ok, { ok: true });
  // A late answer to the timed-out call is ignored without throwing.
  ws.emit('message', JSON.stringify({ id: (JSON.parse(ws.sent[0]!) as { id: number }).id, result: {} }));
  cdp.close();
});

test('parseTimeoutSeconds: 10..7200 whole seconds, 0 or absent is off', () => {
  assert.equal(parseTimeoutSeconds(undefined), 0);
  assert.equal(parseTimeoutSeconds('0'), 0);
  assert.equal(parseTimeoutSeconds('10'), 10);
  assert.equal(parseTimeoutSeconds(' 7200 '), 7200);
  for (const bad of ['9', '7201', '-5', '1.5', 'abc', '', '1e3', '99999999']) {
    assert.throws(() => parseTimeoutSeconds(bad), /--timeout needs a whole number of seconds from 10 to 7200/, bad);
  }
});

test('deadlineExceeded uses the injected clock values and is off at 0', () => {
  assert.equal(deadlineExceeded(1000, 1000 + 10_000, 10), false);
  assert.equal(deadlineExceeded(1000, 1000 + 10_001, 10), true);
  assert.equal(deadlineExceeded(0, 1e12, 0), false);
  assert.equal(deadlineExceeded(0, 1e12, undefined), false);
});

test('collectHeaders reads repeatable --header-b and never echoes a bad value', () => {
  assert.deepEqual(collectHeaders(['--header-b', 'X-User: b', '--header', 'X-User: a', '--header-b=X-Two: 2'], '--header-b'), { 'X-User': 'b', 'X-Two': '2' });
  assert.deepEqual(collectHeaders(['--header-b', 'X-User: b', '--header', 'X-User: a'], '--header'), { 'X-User': 'a' });
  assert.throws(() => collectHeaders(['--header-b', 'nocolonSECRET'], '--header-b'), (e: Error) => /--header-b must look like/.test(e.message) && !e.message.includes('SECRET'));
  assert.throws(() => collectHeaders(['--header', 'nocolon'], '--header'), /--header must look like/);
});

test('sameIdentityWarning: warns only when credentials are shared by both actors', () => {
  assert.equal(sameIdentityWarning({}, undefined), undefined, 'anonymous visitors are the normal case');
  assert.match(sameIdentityWarning({ storageState: 'a.json' }, undefined)!, /same identity.*ONE account/);
  assert.match(sameIdentityWarning({ headers: { 'X-U': '1' } }, {})!, /same identity/);
  assert.match(sameIdentityWarning({ storageState: 'a.json' }, { storageState: 'a.json' })!, /same identity/);
  assert.match(sameIdentityWarning({ login: () => undefined }, undefined)!, /same identity/);
  assert.equal(sameIdentityWarning({ storageState: 'a.json' }, { storageState: 'b.json' }), undefined);
  assert.equal(sameIdentityWarning({ headers: { 'X-U': '1' } }, { headers: { 'x-u': '2' } }), undefined);
});

test('oneLine strips CR, LF and control characters and caps the length', () => {
  assert.equal(oneLine('a\r\nb\u0000c d'), 'a  b c d');
  assert.equal(oneLine('x'.repeat(500), 50).length, 51);
});

test('applyVerifyFile keeps a page-derived finding title to one capped line, and the rendered markdown neutralises it once', () => {
  const ledger = { entries: [{ id: '9.1', verdict: 'met', level: 2, tests: [] }], proven: true } as unknown as Ledger;
  const title = '@someone <img src=x onerror=1> [x](http://e.test) ![i](http://e.test/p.png) `c` | cell\nnew line';
  const finding = { kind: 'violation', severity: 4, title, detail: '', url: '', step: 0, confirmed: true };
  const result = { criterionId: '9.1', criterion: 'c', verdict: 'refuted', outcome: 'concluded', findings: [finding], actions: [], screenshots: [], steps: 1, usage: { input: 0, output: 0 } };
  const file = { issue: '9', title: 't', baseUrl: 'http://x.test', results: [result] } as unknown as VerifyFile;
  const applied = applyVerifyFile(ledger, file);
  const ev = applied.entries[0]!.tests[0]!.evidence!;
  assert.ok(!ev.includes('\n'), 'one line');
  assert.ok(ev.includes('@someone') && ev.includes('<img'), 'stored as plain text, escaped when rendered');
  const row = renderLedgerMarkdown({ issue: '9', title: 'T', proven: false, entries: [{ id: '9.1', text: 'c', verdict: 'failed', tests: applied.entries[0]!.tests }] } as unknown as Ledger).split('\n').find((l) => l.startsWith('| 9.1'))!;
  for (const raw of ['@someone', '<img', '](http', '`c`']) assert.ok(!row.includes(raw), raw);
  assert.ok(row.includes('&#64;someone') && row.includes('&lt;img') && !row.includes('&amp;lt;'), 'escaped once, not twice');
  const longFile = { ...file, results: [{ ...result, findings: [{ ...finding, title: 'y'.repeat(5000) }] }] } as unknown as VerifyFile;
  const long = applyVerifyFile({ entries: [{ id: '9.1', verdict: 'met', tests: [] }], proven: true } as unknown as Ledger, longFile);
  assert.ok(long.entries[0]!.tests[0]!.evidence!.length < 700);
});

test('gotoOriginRefusal gives the replay refusal text for any goto that leaves the app origin', () => {
  assert.equal(gotoOriginRefusal('http://x.test:3000', '/a'), undefined);
  assert.equal(gotoOriginRefusal('http://x.test:3000', 'http://x.test:3000/b?c=1'), undefined);
  for (const url of ['https://evil.test/', 'file:///etc/passwd', 'about:blank', 'javascript:alert(1)', 'http://u:p@x.test:3000/', 'http://x.test:3001/']) {
    assert.equal(gotoOriginRefusal('http://x.test:3000', url), `goto ${JSON.stringify(url)} refused: it leaves the app origin http://x.test:3000`, url);
  }
});
