// A re-run on the same commit updates the `okproof` check run it made before: no second run, and
// annotations (append-only in the Checks API) are sent only when the run does not show them yet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ANNOTATIONS_PER_REQUEST, publishCheck, type Annotation, type CheckOutput } from '../src/checks.js';

const SHA = 'd'.repeat(40);
const env = { GITHUB_ACTIONS: 'true', GITHUB_TOKEN: 't', GITHUB_REPOSITORY: 'o/r', GITHUB_SHA: SHA };

const annotation = (n: number): Annotation => ({ path: 'tests/a.spec.ts', start_line: n, end_line: n, annotation_level: 'failure', title: `1.${n}`, message: `criterion ${n} failed` });

function output(count: number): CheckOutput {
  return { conclusion: 'failure', title: 'okproof: 0 of 1 proven', summary: 's', omitted: 0, annotations: Array.from({ length: count }, (_, i) => annotation(i + 1)) };
}

interface Call {
  url: string;
  method: string;
  body?: { output?: { annotations: Annotation[] }; head_sha?: string };
}

/** A fake Checks API holding one earlier `okproof` run (id 41) with the given annotations already attached. */
function fakeApi(existing: Annotation[], app = 'github-actions') {
  const calls: Call[] = [];
  const f = (async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    calls.push({ url, method, ...(init?.body ? { body: JSON.parse(init.body as string) } : {}) });
    if (method === 'GET' && url.includes('/commits/')) {
      return new Response(JSON.stringify({ check_runs: [{ id: 41, name: 'okproof', app: { slug: app }, output: { annotations_count: existing.length } }] }));
    }
    if (method === 'GET' && url.includes('/check-runs/41/annotations')) {
      const page = Number(new URL(url).searchParams.get('page') ?? '1');
      return new Response(JSON.stringify(existing.slice((page - 1) * 50, page * 50)));
    }
    return new Response(JSON.stringify({ id: 41 }), { status: method === 'POST' ? 201 : 200 });
  }) as unknown as typeof fetch;
  return { f, calls };
}

test('re-run: the existing okproof run is PATCHed (found by name and head sha), never duplicated', async () => {
  const { f, calls } = fakeApi(output(3).annotations);
  const r = await publishCheck(output(3), env, f);
  assert.equal(r.status, 'updated');
  assert.equal(r.annotations, 0, 'the same annotations are not sent twice');
  assert.ok(calls.some((c) => c.url.includes(`/commits/${SHA}/check-runs?check_name=okproof`)), 'looked up by name and head sha');
  assert.equal(calls.filter((c) => c.method === 'POST').length, 0, 'no second check run is created');
  const patches = calls.filter((c) => c.method === 'PATCH');
  assert.equal(patches.length, 1);
  assert.match(patches[0]!.url, /\/check-runs\/41$/);
  assert.equal(patches[0]!.body?.output?.annotations.length, 0);
});

test('re-run: new annotations are appended to the same run in batches of 50', async () => {
  const before = output(60).annotations;
  const { f, calls } = fakeApi(before);
  const r = await publishCheck(output(170), env, f);
  assert.equal(r.status, 'updated');
  assert.equal(r.annotations, 110);
  assert.equal(calls.filter((c) => c.method === 'POST').length, 0);
  const patches = calls.filter((c) => c.method === 'PATCH');
  assert.deepEqual(patches.map((p) => p.body!.output!.annotations.length), [ANNOTATIONS_PER_REQUEST, ANNOTATIONS_PER_REQUEST, 10]);
  assert.ok(patches.every((p) => /\/check-runs\/41$/.test(p.url)), 'every batch goes to the same run');
  assert.equal(patches[0]!.body!.output!.annotations[0]!.start_line, 61, 'the 60 already shown are skipped');
  // Two pages of existing annotations were read (60 > 50).
  assert.equal(calls.filter((c) => c.url.includes('/annotations')).length, 2);
});

test('a first run, and a run made by another app, still create a new check run', async () => {
  const none = fakeApi([]);
  const created = await publishCheck(output(2), { ...env }, (async (url: string, init?: RequestInit) => {
    if (!init?.method) return new Response(JSON.stringify({ check_runs: [] }));
    none.calls.push({ url, method: init.method, body: JSON.parse(init.body as string) });
    return new Response(JSON.stringify({ id: 7 }), { status: 201 });
  }) as unknown as typeof fetch);
  assert.equal(created.status, 'created');
  assert.equal(none.calls[0]!.method, 'POST');
  assert.equal(none.calls[0]!.body?.head_sha, SHA);

  const other = fakeApi(output(2).annotations, 'some-other-app');
  const r = await publishCheck(output(2), env, other.f);
  assert.equal(r.status, 'created');
  assert.equal(other.calls.filter((c) => c.method === 'POST').length, 1);
  assert.equal(other.calls.filter((c) => c.method === 'PATCH').length, 0);
});
