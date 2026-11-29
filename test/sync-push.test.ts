import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendCriteria, pushMissingCriteria } from '../src/sync-push.js';
import { issueCriteria } from '../src/sync.js';

interface Call {
  url: string;
  method: string;
  auth?: string;
  body?: string;
}

function fakeFetch(issue: { title?: string; body?: string; pull_request?: object }, patchStatus = 200) {
  const calls: Call[] = [];
  const impl = (async (url: string | URL | Request, init?: RequestInit) => {
    const headers = (init?.headers ?? {}) as Record<string, string>;
    calls.push({ url: String(url), method: init?.method ?? 'GET', auth: headers.authorization, body: init?.body as string | undefined });
    if (init?.method === 'PATCH') return new Response('{}', { status: patchStatus });
    return new Response(JSON.stringify({ title: 'T', body: '', ...issue }), { status: 200 });
  }) as typeof fetch;
  return { calls, impl };
}

const base = { repo: 'octo/repo', issue: 12, token: 'tok', apiUrl: 'https://api.github.com' };

test('push appends only the missing criteria, with a PATCH to the issue and the original text intact', async () => {
  const body = 'Intro text\n\n- [ ] one\n- [ ] two\n';
  const f = fakeFetch({ body });
  const r = await pushMissingCriteria({ ...base, criteria: ['one', 'three', 'two', 'four  extra'], fetchImpl: f.impl });
  assert.deepEqual(r.added, ['three', 'four extra']);
  assert.equal(r.patched, true);
  const patch = f.calls.find((c) => c.method === 'PATCH')!;
  assert.equal(patch.url, 'https://api.github.com/repos/octo/repo/issues/12');
  assert.equal(patch.auth, 'Bearer tok');
  const sent = JSON.parse(patch.body!).body as string;
  assert.ok(sent.startsWith('Intro text\n\n- [ ] one\n- [ ] two'));
  assert.deepEqual(issueCriteria(sent), ['one', 'two', 'three', 'four extra']);
  assert.deepEqual(Object.keys(JSON.parse(patch.body!)), ['body']);
});

test('push sends nothing when the issue already has every criterion', async () => {
  const f = fakeFetch({ body: '- [ ] one\n- [x] two\n' });
  const r = await pushMissingCriteria({ ...base, criteria: ['one', 'two'], fetchImpl: f.impl });
  assert.equal(r.patched, false);
  assert.deepEqual(f.calls.map((c) => c.method), ['GET']);
});

test('push keeps new criteria inside a scoped "Acceptance criteria" section', () => {
  const body = '## Acceptance criteria\n- [ ] one\n\n## Notes\n- [ ] not a criterion\n';
  const next = appendCriteria(body, ['two']);
  assert.ok(next.startsWith(body.trimEnd()));
  assert.deepEqual(issueCriteria(next), ['one', 'two']);
});

test('push refuses a body it cannot append to safely (ends inside a code block)', () => {
  assert.throws(() => appendCriteria('text\n```\ncode\n', ['two']), /safely/);
});

test('push validates repo, issue, token and API base before any request', async () => {
  const f = fakeFetch({});
  const go = (over: object) => pushMissingCriteria({ ...base, criteria: ['x'], fetchImpl: f.impl, ...over });
  await assert.rejects(go({ repo: 'not a repo' }), /owner\/name/);
  await assert.rejects(go({ repo: 'a/b/../c' }), /owner\/name/);
  await assert.rejects(go({ issue: 0 }), /positive integer/);
  await assert.rejects(go({ issue: 1.5 }), /positive integer/);
  await assert.rejects(go({ token: undefined }), /issues: write/);
  await assert.rejects(go({ token: '' }), /issues: write/);
  await assert.rejects(go({ apiUrl: 'http://api.github.com' }), /https/);
  await assert.rejects(go({ apiUrl: 'https://user:pw@evil.example' }), /https/);
  assert.equal(f.calls.length, 0);
});

test('push surfaces a refused update and never patches a pull request', async () => {
  const denied = fakeFetch({ body: '- [ ] one\n' }, 403);
  await assert.rejects(pushMissingCriteria({ ...base, criteria: ['two'], fetchImpl: denied.impl }), /issues: write/);
  const pr = fakeFetch({ pull_request: {} });
  await assert.rejects(pushMissingCriteria({ ...base, criteria: ['two'], fetchImpl: pr.impl }), /pull request/);
  assert.ok(!pr.calls.some((c) => c.method === 'PATCH'));
});
