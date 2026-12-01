// Sequence checks: zero-token, replay-confirmed probes that need more than one
// screen or one person.
//
//   n-records              create three records through the same form in one session, and
//                          assert every earlier record is still there after each new one
//                          and after a fresh load ("the second record overwrote the first")
//   two-actors             two independent browser contexts act on the same app: neither's
//                          data may be lost when the other acts, and neither's entered
//                          values may show up in the other's form
//   in-app-navigation      reach a page by clicking, not by typing its URL, and compare
//                          with loading it fresh
//
// They live in their own registry, not in PROBES, and match criteria by their own keywords.
// Anything they report is replayed in fresh browsers first, like every probe finding.
import { Browser, type Page, type WaitUntil } from '../driver/index.js';
import { newBrowserContext, type BrowserContext } from '../driver/contexts.js';
import { execute, isAssertion, parseSnapshotRefs, type Action } from './actions.js';
import type { Violation } from './agent.js';
import { attributeFinding } from './attribution.js';
import { jsLiteral, type PreparedAuth } from './auth.js';
import { REFUTE_SEVERITY, type Finding } from './detectors.js';
import { gotoOriginRefusal } from './safety.js';
import { INSPECT_SCRIPT, type InspectResult } from './probe-dom.js';
import { SUCCESS_WORDS, fillForm, isTextbox, submitTarget, target, type Probe, type ProbeId, type ProbeResult, type RunProbeOptions } from './probes.js';
import type { ReplayResult } from './replay.js';
import type { ResultFinding } from './types.js';

export type ActorAction = Action & { actor?: string };

export const hasActors = (actions: Action[]): boolean => actions.some((a) => (a as ActorAction).actor !== undefined);

const pageText = (page: Page): Promise<string> => page.evaluate<string>("(document.body?document.body.innerText:'')+'\\n'+Array.from(document.querySelectorAll('input,textarea,select')).map(function(e){return e.value}).join('\\n')");
const listed = (page: Page, marker: string): Promise<boolean> =>
  page.evaluate<boolean>(`Array.prototype.some.call(document.querySelectorAll('li,tr,[role=listitem],[role=row]'),function(e){return (e.innerText||'').indexOf(${jsLiteral(marker)})>=0})`);

// ------------------------------------------------------------------ single-session sequences

const N = 3;

const nRecords: Probe = {
  id: 'n-records',
  title: 'A new record overwrites or removes an earlier one',
  severity: 4,
  keywords: [],
  catches: 'the second record replacing the first through stale form state, or earlier records vanishing as more are added',
  async run(s) {
    const info = await s.start();
    if (!info) return;
    const entries = await s.entries();
    const boxes = entries.filter(isTextbox);
    const submit = submitTarget(entries, info);
    if (boxes.length === 0 || !submit) { s.note = 'no form with a text field and a submit button'; return; }
    const seen: string[] = [];
    for (let k = 0; k < N; k++) {
      const marker = s.marker();
      const before = (await pageText(s.page)).toLowerCase();
      if (!(await fillForm(s, boxes, marker)) || !(await s.step({ type: 'click', ...target(submit) }))) return;
      const after = (await pageText(s.page)).toLowerCase();
      const accepted = (await listed(s.page, marker)) || SUCCESS_WORDS.some((w) => after.includes(w) && !before.includes(w));
      if (!accepted) { s.note = k === 0 ? 'the app gave no sign it accepted the input' : s.note; break; }
      for (const earlier of seen) {
        if (await s.claim(
          { title: this.title, expected: `record ${seen.indexOf(earlier) + 1} is still there after record ${k + 1} was added`, actual: `${JSON.stringify(earlier)} was visible after it was added, but is gone after adding record ${k + 1}` },
          { type: 'assertText', text: earlier, present: true },
        )) return;
      }
      if ((await pageText(s.page)).includes(marker)) seen.push(marker);
    }
    if (seen.length < 2) { s.note ||= 'the app does not show records after adding them, so earlier ones cannot be compared'; return; }
    if (!(await s.step({ type: 'goto', url: await s.currentPath() }))) return;
    for (const m of seen) {
      if (await s.claim(
        { title: 'A record added in a sequence is lost after reload', expected: 'every record added is still there after loading the page again', actual: `${JSON.stringify(m)} is missing after a fresh load` },
        { type: 'assertText', text: m, present: true },
      )) return;
    }
  },
};

const inAppNavigation: Probe = {
  id: 'in-app-navigation',
  title: 'A page reached by clicking differs from the same page loaded fresh',
  severity: 3,
  keywords: [],
  catches: 'a link or button flow that lands on a blank or different page, or throws, while loading the same URL directly works',
  keep: (f) => f.kind === 'page-exception',
  async run(s) {
    const info = await s.start();
    if (!info) return;
    const seen = new Set<string>();
    const links = info.links.filter((l) => !seen.has(l.href) && seen.add(l.href)).slice(0, 3);
    if (links.length === 0) { s.note = 'no same-origin link to follow'; return; }
    for (const l of links) {
      // Control: the page loaded fresh by URL.
      if (!(await s.step({ type: 'goto', url: l.href }))) return;
      const heading = (await s.page.evaluate<string>("(document.querySelector('h1')||{innerText:''}).innerText.replace(/\\s+/g,' ').trim().slice(0,80)")).trim();
      // Subject: the same page reached by clicking.
      if (!(await s.step({ type: 'goto', url: info.path }))) return;
      if (!(await s.step({ type: 'click', role: 'link', name: l.name, nth: l.nth }))) { s.note = ''; continue; }
      if ((await s.currentPath()) !== l.href && (await s.currentPath()) === info.path) continue; // it did not navigate
      if (await s.claim({ title: this.title + ` (${l.href}: blank)`, expected: 'clicking through shows the same content as loading the URL' }, { type: 'assertCheck', check: { kind: 'notBlank' } })) return;
      if (heading.length >= 3 && await s.claim({ title: this.title + ` (${l.href}: different heading)`, expected: `the page shows its heading ${JSON.stringify(heading)}`, actual: 'a different page was shown after clicking through' }, { type: 'assertText', text: heading, present: true })) return;
    }
  },
};

export const SEQUENCES: readonly Probe[] = [nRecords, inAppNavigation];

/** Keywords of the sequences, including two-actors (which has its own runner). */
const KEYWORDS: Record<string, string[]> = {
  'n-records': ['second record', 'second item', 'second entry', 'multiple', 'several', 'each record', 'every record', 'another record', 'add another', 'overwrite', 'overwrites', 'overwritten', 'many records', 'more than one'],
  'two-actors': ['concurrent', 'concurrently', 'two users', 'another user', 'other user', 'other users', 'isolated', 'isolation', 'session', 'sessions', 'simultaneous', 'simultaneously', 'each user', 'private', 'leak', 'leaks'],
  'in-app-navigation': ['navigate', 'navigates', 'navigation', 'click through', 'clicking through', 'menu', 'deep link', 'link', 'links'],
};
const ISOLATION_WORDS = ['isolated', 'isolation', 'another user', 'other user', 'other users', 'private', 'leak', 'leaks', 'each user', 'session', 'sessions'];

function tokens(text: string): string[] {
  const out: string[] = [];
  let cur = '';
  for (const ch of text.toLowerCase()) {
    if ((ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9')) cur += ch;
    else if (cur) { out.push(cur); cur = ''; }
  }
  if (cur) out.push(cur);
  return out;
}
const hasPhrase = (t: string[], phrase: string): boolean => {
  const p = tokens(phrase);
  for (let i = 0; i + p.length <= t.length; i++) if (p.every((w, j) => t[i + j] === w)) return true;
  return false;
};

/** Sequence ids whose keywords appear in a criterion (whole words). */
export function matchSequences(criterion: string): ProbeId[] {
  const t = tokens(criterion);
  return (Object.keys(KEYWORDS) as ProbeId[]).filter((id) => KEYWORDS[id]!.some((k) => hasPhrase(t, k)));
}

/** True when the criterion is about isolation between visitors, which makes seeing another's records a finding. */
export const wantsIsolation = (criterion: string): boolean => ISOLATION_WORDS.some((k) => hasPhrase(tokens(criterion), k));

export const sequenceById = (id: string): Probe | undefined => SEQUENCES.find((p) => p.id === id);

// ------------------------------------------------------------------ two actors

const ACTORS = ['A', 'B'] as const;

class ActorSession {
  readonly actions: ActorAction[] = [];
  readonly violations: Violation[] = [];
  readonly findings: Finding[] = [];
  note = '';
  constructor(readonly pages: Record<string, Page>, readonly baseUrl: string) {}

  async step(actor: string, a: Action): Promise<boolean> {
    const r = await execute(this.pages[actor]!, a, { baseUrl: this.baseUrl, resolveByLabel: true });
    if (!r.ran) { this.note ||= r.error ?? 'an action could not run'; return false; }
    this.actions.push({ ...a, actor });
    return true;
  }

  /** Runs an assertion on one actor's page; true when it FAILED (the bug is present). */
  async claim(actor: string, v: { title: string; expected: string; actual: string }, check: Action): Promise<boolean> {
    if (!isAssertion(check)) throw new Error('claim needs an assertion');
    const r = await execute(this.pages[actor]!, check, { baseUrl: this.baseUrl, resolveByLabel: true });
    if (!r.ran) { this.note ||= r.error ?? 'an assertion could not run'; return false; }
    this.actions.push({ ...check, actor });
    if (r.passed !== false) return false;
    const index = this.actions.length - 1;
    this.violations.push({ title: v.title, expected: v.expected, actual: v.actual, assertIndex: index, liveMessage: r.message ?? '' });
    this.findings.push({ kind: 'violation', severity: 4, title: v.title, detail: `expected: ${v.expected}\nactual: ${v.actual}`, url: await this.pages[actor]!.url().catch(() => ''), step: index });
    return true;
  }
}

const TITLE_LOST = 'One visitor\'s data is lost when another visitor acts';
const TITLE_LEAK = 'One visitor\'s entered values appear for another visitor';
const TITLE_SEEN = 'Another visitor\'s records are visible in an isolated session';

async function twoActorsScript(s: ActorSession, isolated: boolean): Promise<void> {
  if (!(await s.step('A', { type: 'goto', url: '/' })) || !(await s.step('B', { type: 'goto', url: '/' }))) return;
  const pageA = s.pages.A!;
  const info = await pageA.evaluate<InspectResult>(INSPECT_SCRIPT);
  const entries = parseSnapshotRefs((await pageA.snapshot()).text);
  const boxes = entries.filter(isTextbox);
  const submit = submitTarget(entries, info);
  if (boxes.length === 0 || !submit) { s.note = 'no form with a text field and a submit button'; return; }
  const sub = async (actor: string, marker: string): Promise<boolean> => {
    const page = s.pages[actor]!;
    const es = parseSnapshotRefs((await page.snapshot()).text);
    const bx = es.filter(isTextbox);
    const sb = submitTarget(es, await page.evaluate<InspectResult>(INSPECT_SCRIPT));
    if (bx.length === 0 || !sb) return false;
    const before = (await pageText(page)).toLowerCase();
    for (const b of bx.slice(0, 3)) if (!(await s.step(actor, { type: 'type', text: marker, ...target(b) }))) return false;
    if (!(await s.step(actor, { type: 'click', ...target(sb) }))) return false;
    const after = (await pageText(page)).toLowerCase();
    return (await listed(page, marker)) || SUCCESS_WORDS.some((w) => after.includes(w) && !before.includes(w));
  };
  const markerA = `okproofA${Date.now().toString(36)}`;
  const markerB = `okproofB${Date.now().toString(36)}`;
  if (!(await sub('A', markerA))) { s.note ||= 'the app gave no sign it accepted the input'; return; }
  // Control: A's record survives a fresh load on its own. If not, that is persistence, not a two-actor problem.
  if (!(await s.step('A', { type: 'goto', url: '/' }))) return;
  const ownVisible = (await pageText(pageA)).includes(markerA);
  // B arrives: A's entered value must not be in B's form.
  if (!(await s.step('B', { type: 'goto', url: '/' }))) return;
  if (await s.claim('B', { title: TITLE_LEAK, expected: 'a visitor\'s form does not start with another visitor\'s input', actual: `${JSON.stringify(markerA)}, entered by the other visitor, is in this visitor's form` }, { type: 'assertCheck', check: { kind: 'noFieldValue', text: markerA } })) return;
  if (isolated && await s.claim('B', { title: TITLE_SEEN, expected: 'the other visitor\'s records are not shown', actual: `${JSON.stringify(markerA)} is visible to the other visitor` }, { type: 'assertText', text: markerA, present: false })) return;
  if (!ownVisible) { s.note ||= 'the app does not show A\'s record again after a reload, so overwriting cannot be judged'; return; }
  if (!(await sub('B', markerB))) return;
  // B acted: A must still see its own record.
  if (!(await s.step('A', { type: 'goto', url: '/' }))) return;
  await s.claim('A', { title: TITLE_LOST, expected: 'a visitor\'s own record is still there after another visitor adds theirs', actual: `${JSON.stringify(markerA)} is gone for its owner after the other visitor added ${JSON.stringify(markerB)}` }, { type: 'assertText', text: markerA, present: true });
}

/** Replays actor-tagged actions, one fresh browser context per actor, in one fresh Chrome. */
export async function replayWithActors(
  actions: Action[],
  o: { baseUrl: string; chrome?: string; waitUntil?: WaitUntil; auth?: PreparedAuth; /** The second actor's own identity; absent means actor B uses `auth` too. */ authB?: PreparedAuth },
): Promise<ReplayResult> {
  const browser = await Browser.launch({ executablePath: o.chrome, waitUntil: o.waitUntil });
  const contexts: BrowserContext[] = [];
  try {
    return await replayActorActions(actions, o.baseUrl, async (actor) => {
      const ctx = await newBrowserContext(browser, o.waitUntil);
      contexts.push(ctx);
      const page = await ctx.newPage();
      await (actor === 'B' && o.authB ? o.authB : o.auth)?.apply(page, o.baseUrl);
      return page;
    });
  } finally {
    for (const c of contexts) await c.dispose();
    await browser.close();
  }
}

/**
 * The replay loop itself, with the page for each actor supplied by `pageFor` (called once per actor). Every goto is held to the
 * app origin exactly as replay() does: a repro file is repository data and must not steer a browser to another host.
 */
export async function replayActorActions(actions: Action[], baseUrl: string, pageFor: (actor: string) => Promise<Page>): Promise<ReplayResult> {
  const pages = new Map<string, Page>();
  const result: ReplayResult = { steps: [], findings: [], assertionFailed: new Map() };
  for (let i = 0; i < actions.length; i++) {
    const a = actions[i] as ActorAction;
    const actor = a.actor ?? 'A';
    if (a.type === 'goto') {
      const error = gotoOriginRefusal(baseUrl, a.url);
      if (error) {
        result.steps.push({ index: i, action: a, ran: false, error });
        result.abortedAt = i;
        result.abortReason = error;
        result.refusedOrigin = true;
        break;
      }
    }
    let page = pages.get(actor);
    if (!page) {
      page = await pageFor(actor);
      pages.set(actor, page);
    }
    const r = await execute(page, a, { baseUrl, resolveByLabel: true });
    result.steps.push({ index: i, action: a, ran: r.ran, error: r.error, passed: r.passed, message: r.message });
    if (!r.ran) {
      result.abortedAt = i;
      result.abortReason = r.error;
      if (r.refusedOrigin) result.refusedOrigin = true;
      break;
    }
    if (isAssertion(a)) result.assertionFailed.set(i, r.passed === false);
  }
  return result;
}

/** Runs the two-actor check in a fresh Chrome (two contexts), then confirms any finding by replaying in another. */
export async function runTwoActors(o: RunProbeOptions & { isolated?: boolean; authB?: PreparedAuth }): Promise<ProbeResult> {
  const base: ProbeResult = { id: 'two-actors', title: TITLE_LOST, applicable: false, actions: [], violations: [], findings: [], screenshots: [], refuted: false };
  const browser = await Browser.launch({ executablePath: o.chrome, waitUntil: o.waitUntil });
  const contexts: BrowserContext[] = [];
  let session: ActorSession;
  try {
    const pages: Record<string, Page> = {};
    for (const actor of ACTORS) {
      const ctx = await newBrowserContext(browser, o.waitUntil);
      contexts.push(ctx);
      pages[actor] = await ctx.newPage();
      await (actor === 'B' && o.authB ? o.authB : o.auth)?.apply(pages[actor]!, o.baseUrl);
    }
    session = new ActorSession(pages, o.baseUrl);
    try {
      await twoActorsScript(session, o.isolated === true);
    } catch (e) {
      return { ...base, error: (e as Error).message, actions: session.actions };
    }
  } finally {
    for (const c of contexts) await c.dispose();
    await browser.close();
  }
  if (session.violations.length === 0) {
    return { ...base, applicable: session.actions.length > 0 && session.note === '', note: session.note || undefined, actions: session.actions };
  }
  const replayed = await replayWithActors(session.actions, { baseUrl: o.baseUrl, chrome: o.chrome, waitUntil: o.waitUntil, auth: o.auth, authB: o.authB });
  const findings: ResultFinding[] = session.findings.map((f) => ({
    ...attributeFinding(f, { baseUrl: o.baseUrl, strict: o.strictDetectors }),
    confirmed: session.violations.some((v) => v.assertIndex === f.step && v.title === f.title && replayed.assertionFailed.get(v.assertIndex) === true),
  }));
  return {
    ...base,
    applicable: true,
    actions: session.actions,
    violations: session.violations,
    findings,
    refuted: findings.some((f) => f.confirmed && !f.downgraded && f.severity >= REFUTE_SEVERITY),
  };
}
