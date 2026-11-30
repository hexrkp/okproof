// Proof-first release, item 2: root-cause variant probes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateVariants, narrowFix, runVariants, variantSummary } from '../src/verify/variants.js';
import { probeById, runProbe } from '../src/verify/probes.js';
import { verifyWithProbes } from '../src/verify/probe-run.js';
import { replayOnly } from '../src/verify/run.js';
import type { Action } from '../src/verify/actions.js';
import { skip } from './verify-fixture.js';

// ---------------------------------------------------------------- pure generation

test('generateVariants: value, repetition, navigation and environment variants; assertions on the input are rewritten or not-comparable', () => {
  const actions: Action[] = [
    { type: 'goto', url: '/' },
    { type: 'type', role: 'textbox', name: 'Note', nth: 0, text: 'okproofabc' },
    { type: 'click', role: 'button', name: 'Save', nth: 0 },
    { type: 'goto', url: '/' },
    { type: 'assertText', text: 'okproofabc', present: true },
  ];
  const specs = generateVariants({ actions, violations: [{ title: 't', expected: 'e', actual: 'a', assertIndex: 4 }], detectors: [] });
  const by = Object.fromEntries(specs.map((s) => [s.name, s]));
  assert.deepEqual(specs.map((s) => s.name), ['whitespace-padded', 'whitespace-only', 'empty', 'very-long', 'unicode-rtl', 'special-characters', 'max-number', 'min-number', 'repeat-x2', 'repeat-x3', 'after-reload', 'after-back-forward', 'width-375', 'offline-online']);
  assert.match(by['whitespace-only']!.notComparable ?? '', /replaces/);
  assert.match(by.empty!.notComparable ?? '', /replaces/);
  assert.match(by['max-number']!.notComparable ?? '', /not a number/);
  // An embedding variant keeps the marker, so the same assertion is reused.
  assert.equal((by['very-long']!.actions[1] as { text: string }).text.startsWith('okproofabc'), true);
  assert.deepEqual(by['very-long']!.checks, [4]);
  assert.equal((by['whitespace-padded']!.actions[4] as { text: string }).text, '   okproofabc   ');
  // repeat-x2 duplicates the click right after itself and shifts the assertion by one.
  assert.equal(by['repeat-x2']!.actions.length, actions.length + 1);
  assert.equal(by['repeat-x2']!.actions[3]!.type, 'click');
  assert.deepEqual(by['repeat-x2']!.checks, [5]);
  assert.equal(by['repeat-x3']!.checks[0], 6);
  // Navigation and environment variants insert before the first failing assertion.
  assert.deepEqual(by['after-reload']!.actions.slice(3, 6).map((a) => a.type), ['goto', 'reload', 'assertText']);
  assert.deepEqual(by['after-back-forward']!.actions.slice(4, 6).map((a) => a.type), ['back', 'forward']);
  assert.deepEqual(by['offline-online']!.actions.slice(4, 6).map((a) => a.type === 'offline' && a.on), [true, false]);
  assert.deepEqual(by['width-375']!.actions[4], { type: 'setViewport', width: 375, height: 812 });
});

test('generateVariants: numeric input gets max and min; no typed input makes value variants not-comparable', () => {
  const num: Action[] = [{ type: 'type', role: 'textbox', name: 'Qty', nth: 0, text: '3' }, { type: 'click', role: 'button', name: 'Add', nth: 0 }, { type: 'assertText', text: '3', present: true }];
  const by = Object.fromEntries(generateVariants({ actions: num, violations: [{ title: 't', expected: 'e', actual: 'a', assertIndex: 2 }], detectors: [] }).map((s) => [s.name, s]));
  assert.equal(by['max-number']!.notComparable, undefined);
  assert.equal((by['max-number']!.actions[2] as { text: string }).text, '9007199254740991');
  assert.equal((by['min-number']!.actions[0] as { text: string }).text, '-9007199254740991');
  const none = generateVariants({ actions: [{ type: 'goto', url: '/' }, { type: 'assertCheck', check: { kind: 'notBlank' } }], violations: [{ title: 't', expected: 'e', actual: 'a', assertIndex: 1 }], detectors: [] });
  assert.equal(none.find((s) => s.name === 'empty')!.notComparable, 'the repro types no input');
  assert.equal(none.find((s) => s.name === 'repeat-x2')!.notComparable !== undefined, true);
});

test('summary and narrow-fix wording', () => {
  const v = [{ name: 'empty', result: 'fails' as const }, { name: 'very-long', result: 'passes' as const }, { name: 'max-number', result: 'not-comparable' as const }];
  assert.equal(variantSummary(v), 'class breadth: 1 of 2 comparable variants also fail (empty)');
  assert.match(narrowFix(false, v) ?? '', /NARROW FIX.*empty/);
  assert.equal(narrowFix(true, v), undefined);
  assert.equal(narrowFix(false, [{ name: 'a', result: 'passes' }]), undefined);
});

// ---------------------------------------------------------------- live: class versus single example

/** A form whose page goes blank when `blank(value)` says so. Mutable, so a "fix" can be applied between runs. */
async function startBlankApp(initial: string): Promise<{ url: string; setBlank(expr: string): void; close(): Promise<void> }> {
  let cond = initial;
  const server: Server = createServer((req, res) => {
    if (req.url === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Form</title></head><body>
<h1>Form</h1><form id="f"><label>Text <input id="t" autocomplete="off"></label> <button type="submit">Save</button></form><ul id="l"></ul>
<script>document.getElementById('f').addEventListener('submit',function(e){e.preventDefault();var v=document.getElementById('t').value;
if(${cond}){document.body.innerHTML='';return}
var li=document.createElement('li');li.textContent=v;document.getElementById('l').appendChild(li);});</script></body></html>`);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    setBlank: (e) => { cond = e; },
    close: () => new Promise<void>((r) => { server.closeAllConnections(); server.close(() => r()); }),
  };
}

async function reproFrom(url: string) {
  const r = await runProbe(probeById('hostile-input')!, { baseUrl: url });
  assert.equal(r.refuted, true, JSON.stringify(r.findings));
  const titles = new Set(r.findings.filter((f) => f.confirmed).map((f) => f.title));
  return { actions: r.actions, violations: r.violations.filter((v) => titles.has(v.title)).map(({ title, expected, actual, assertIndex }) => ({ title, expected, actual, assertIndex })), detectors: [] };
}

const result = (v: { name: string; result: string }[], name: string): string | undefined => v.find((x) => x.name === name)?.result;

test('a defect that hits a class (empty AND whitespace input) shows as broad; the unaffected values pass', { skip, timeout: 240000 }, async () => {
  const app = await startBlankApp('!v.trim()');
  try {
    const v = await runVariants(await reproFrom(app.url), { baseUrl: app.url });
    assert.equal(result(v, 'empty'), 'fails');
    assert.equal(result(v, 'whitespace-only'), 'fails');
    assert.equal(result(v, 'whitespace-padded'), 'fails');
    assert.equal(result(v, 'very-long'), 'passes');
    assert.equal(result(v, 'unicode-rtl'), 'passes');
    assert.equal(result(v, 'special-characters'), 'passes');
    assert.equal(result(v, 'max-number'), 'not-comparable');
    assert.match(variantSummary(v), /class breadth: [3-9] of/);
  } finally {
    await app.close();
  }
});

test('a defect that hits only the exact example is narrow: whitespace variants pass', { skip, timeout: 240000 }, async () => {
  const app = await startBlankApp("v===''");
  try {
    const v = await runVariants(await reproFrom(app.url), { baseUrl: app.url });
    assert.equal(result(v, 'empty'), 'fails');
    assert.equal(result(v, 'whitespace-only'), 'passes');
    assert.equal(result(v, 'very-long'), 'passes');
  } finally {
    await app.close();
  }
});

test('verify records variants in the repro file; replay-only --variants reports a narrow fix', { skip, timeout: 300000 }, async () => {
  const app = await startBlankApp('!v.trim()');
  const dir = await mkdtemp(join(tmpdir(), 'okproof-variants-'));
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, '1.md'), '## #1 Form\n- [ ] Form input is validated\n');
  try {
    const out = await verifyWithProbes({ mode: 'only', dir, baseUrl: app.url, maxSteps: 3, variants: true });
    const r = out.runs[0]!.results[0]!;
    assert.equal(r.verdict, 'refuted');
    const repro = JSON.parse(await readFile(r.repro!, 'utf8'));
    assert.ok(Array.isArray(repro.variants) && repro.variants.length >= 10);
    assert.equal(repro.variants.find((x: { name: string }) => x.name === 'whitespace-only').result, 'fails');

    // The "fix" handles exactly the empty string. The example passes now; the class is still broken.
    app.setBlank("v.length>0&&!v.trim()&&v!==''");
    const plain = await replayOnly({ dir, baseUrl: app.url });
    assert.equal(plain[0]!.reproduced, false, 'the exact example (empty input) passes now');
    const wide = await replayOnly({ dir, baseUrl: app.url, variants: true });
    assert.equal(wide[0]!.reproduced, true, 'a narrow fix still fails the class');
    assert.ok(wide[0]!.lines.some((l) => l.startsWith('NARROW FIX')), wide[0]!.lines.join('\n'));
    assert.ok(wide[0]!.lines.some((l) => l.startsWith('variant whitespace-only: fails')));
  } finally {
    await app.close();
  }
});
