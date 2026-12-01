// The action vocabulary. Actions are plain JSON so a run can be saved and
// replayed with no model. Refs change with every snapshot, so click/type also
// record the element's role and accessible name; replay resolves by those.
import { runCheck } from './checks.js';
import { isSameOriginNavigation, viewportInRange } from './safety.js';
export const ASSERTIONS = new Set(['assertText', 'assertUrl', 'assertNoProblems', 'assertCheck']);
export const isAssertion = (a) => ASSERTIONS.has(a.type);
// Three linear regexes instead of one with a lazy wildcard, which could run in
// polynomial time on crafted input (CodeQL js/polynomial-redos).
const LINE_ROLE = /^\s*- (\S+)/;
const LINE_NAME = /^\s*- \S+ ("(?:[^"\\]|\\.)*")/;
const LINE_REF = /\[ref=(e\d+)\]/;
const REF_LINE = {
    exec(line) {
        const role = LINE_ROLE.exec(line);
        const ref = LINE_REF.exec(line);
        if (!role || !ref)
            return null;
        return [line, role[1], LINE_NAME.exec(line)?.[1], ref[1]];
    },
};
/** Reads every interactive element out of snapshot text, with its role, name and nth. */
export function parseSnapshotRefs(text) {
    const seen = new Map();
    const out = [];
    for (const line of text.split('\n')) {
        const m = REF_LINE.exec(line);
        if (!m)
            continue;
        const role = m[1];
        let name = '';
        if (m[2]) {
            try {
                name = JSON.parse(m[2]);
            }
            catch {
                name = m[2].slice(1, -1);
            }
        }
        const key = `${role}\u0000${name}`;
        const nth = seen.get(key) ?? 0;
        seen.set(key, nth + 1);
        out.push({ ref: m[3], role, name, nth });
    }
    return out;
}
export function describeTarget(t) {
    return `${t.role} ${JSON.stringify(t.name)}${t.nth > 0 ? ` #${t.nth + 1}` : ''}`;
}
/** Words that name a control whose click changes or destroys real data. Matched as whole words, case-insensitively. */
const DESTRUCTIVE_WORDS = new Set(['delete', 'remove', 'destroy', 'drop', 'pay', 'purchase', 'transfer', 'erase', 'terminate', 'wipe', 'confirm', 'yes', 'ok', 'checkout', 'submit']);
const CANCEL_OBJECTS = new Set(['subscription', 'plan', 'membership', 'account', 'order']);
/** True when a control's accessible name says it deletes, pays, transfers or cancels something. Heuristic, linear, no regex from input. */
export function isDestructiveName(name) {
    const words = [];
    let cur = '';
    for (const ch of name.toLowerCase()) {
        if ((ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9'))
            cur += ch;
        else if (cur) {
            words.push(cur);
            cur = '';
        }
    }
    if (cur)
        words.push(cur);
    for (let i = 0; i < words.length; i++) {
        if (DESTRUCTIVE_WORDS.has(words[i]))
            return true;
        if (words[i] === 'place' && words[i + 1] === 'order')
            return true;
        if (words[i] === 'cancel' && words.slice(i + 1, i + 3).some((w) => CANCEL_OBJECTS.has(w)))
            return true;
    }
    return false;
}
let readOnlyDefault = false;
let allowExternalDefault = false;
/** Whether read-only mode is the default for `execute` and the link checker. */
export function isReadOnlyDefault() {
    return readOnlyDefault;
}
/** Lets clicks and redirects leave the app origin (--allow-external-navigation). Off by default. */
export function setAllowExternalNavigationDefault(on) {
    allowExternalDefault = on;
}
/** Sets whether `execute` refuses destructive clicks when the context does not say. The CLI turns it on in CI. */
export function setReadOnlyDefault(on) {
    readOnlyDefault = on;
}
/** Stores same-origin URLs as paths so a repro is portable between environments. */
export function normalizeUrl(url, baseUrl) {
    const base = new URL(baseUrl);
    const u = new URL(url, base);
    return u.origin === base.origin ? u.pathname + u.search + u.hash : u.href;
}
async function settle(page) {
    for (let i = 0; i < 30; i++) {
        const state = await page.evaluate('document.readyState').catch(() => 'loading');
        if (state === 'complete')
            break;
        await new Promise((r) => setTimeout(r, 100));
    }
    await new Promise((r) => setTimeout(r, 250));
}
/** Text a user can see: rendered text plus the values of form fields. */
const PAGE_TEXT = "(document.body ? document.body.innerText : '') + '\\n' + " +
    "Array.from(document.querySelectorAll('input,textarea,select')).map(function(e){return e.value}).join('\\n')";
export async function pageText(page) {
    return page.evaluate(PAGE_TEXT);
}
function resolveRef(entries, t) {
    return entries.find((e) => e.role === t.role && e.name === t.name && e.nth === t.nth)?.ref;
}
/** Runs one action. Never throws for ordinary failures: they come back in the result. */
export async function execute(page, action, ctx) {
    const guardOrigin = !(ctx.allowExternalNavigation ?? allowExternalDefault);
    const appOrigin = guardOrigin ? originOf(ctx.baseUrl) : undefined;
    const leavesBeforeAction = ACTS_ON_PAGE.has(action.type);
    try {
        if (appOrigin !== undefined && leavesBeforeAction) {
            const here = await page.url().catch(() => '');
            if (here !== '' && here !== 'about:blank' && !isSameOriginNavigation(appOrigin, here))
                return offOrigin(here, appOrigin);
        }
        const r = await run(page, action, ctx);
        if (appOrigin !== undefined && r.ran && NAVIGATES.has(action.type)) {
            const here = await page.url().catch(() => '');
            if (here !== '' && here !== 'about:blank' && !isSameOriginNavigation(appOrigin, here))
                return offOrigin(here, appOrigin);
        }
        return r;
    }
    catch (e) {
        return { ran: false, error: e.message };
    }
}
const ACTS_ON_PAGE = new Set(['click', 'dblclick', 'type', 'press', 'reload']);
const NAVIGATES = new Set(['click', 'dblclick', 'type', 'press', 'reload', 'back', 'forward']);
function originOf(url) {
    try {
        return new URL(url).origin;
    }
    catch {
        return undefined;
    }
}
function offOrigin(here, appOrigin) {
    let shown = here;
    try {
        const u = new URL(here);
        shown = u.origin;
    }
    catch { /* keep as is */ }
    return { ran: false, refusedOrigin: true, error: `the page is on ${shown}, which is outside the app origin ${appOrigin}. Pass --allow-external-navigation to permit it.` };
}
/** Form-submitting keystrokes in read-only mode: Enter with focus inside a form, or text with a newline. */
async function enterInForm(page) {
    return page.evaluate("!!(document.activeElement && document.activeElement.closest && document.activeElement.closest('form'))").catch(() => true);
}
async function run(page, action, ctx) {
    const readOnly = ctx.readOnly ?? readOnlyDefault;
    try {
        switch (action.type) {
            case 'goto':
                await page.goto(new URL(action.url, ctx.baseUrl).href);
                await settle(page);
                return { ran: true };
            case 'click':
            case 'dblclick':
            case 'type': {
                if (action.type !== 'type' && readOnly && isDestructiveName(action.name)) {
                    return { ran: false, error: `read-only mode: refusing to click ${describeTarget(action)}, which looks destructive. Pass --allow-destructive to permit it (use a disposable environment).` };
                }
                if (action.type === 'type' && readOnly && (action.text.includes(String.fromCharCode(10)) || action.text.includes(String.fromCharCode(13)))) {
                    return { ran: false, error: 'read-only mode: refusing to type a newline, which can submit a form. Pass --allow-destructive to permit it (use a disposable environment).' };
                }
                let ref = ctx.resolveByLabel ? undefined : action.ref;
                if (!ref) {
                    const entries = parseSnapshotRefs((await page.snapshot()).text);
                    ref = resolveRef(entries, action);
                    if (!ref)
                        return { ran: false, error: `No ${describeTarget(action)} on the page` };
                }
                if (action.type === 'click')
                    await page.click(ref);
                else if (action.type === 'dblclick')
                    await page.doubleClick(ref);
                else
                    await page.type(ref, action.text);
                await settle(page);
                return { ran: true };
            }
            case 'press':
                if (readOnly && action.key === 'Enter' && (await enterInForm(page))) {
                    return { ran: false, error: 'read-only mode: refusing to press Enter inside a form, which submits it. Pass --allow-destructive to permit it (use a disposable environment).' };
                }
                await page.press(action.key);
                await settle(page);
                return { ran: true };
            case 'setViewport':
                if (!viewportInRange(action.width, action.height)) {
                    return { ran: false, error: `setViewport ${JSON.stringify(action.width)}x${JSON.stringify(action.height)} is outside the allowed range 200..4000` };
                }
                await page.setViewport(action.width, action.height);
                await settle(page);
                return { ran: true };
            case 'reload':
                await page.reload();
                await settle(page);
                return { ran: true };
            case 'back': {
                const moved = await page.back();
                await settle(page);
                return moved ? { ran: true } : { ran: false, error: 'No earlier history entry to go back to' };
            }
            case 'forward': {
                const moved = await page.forward();
                await settle(page);
                return moved ? { ran: true } : { ran: false, error: 'No later history entry to go forward to' };
            }
            case 'offline':
                await page.setOffline(action.on);
                return { ran: true };
            case 'assertText': {
                const found = (await pageText(page)).includes(action.text);
                const passed = found === action.present;
                return {
                    ran: true,
                    passed,
                    message: passed ? undefined : `expected text ${JSON.stringify(action.text)} to be ${action.present ? 'present' : 'absent'}, but it was ${found ? 'present' : 'absent'}`,
                };
            }
            case 'assertUrl': {
                const url = await page.url();
                const passed = url.includes(action.includes);
                return { ran: true, passed, message: passed ? undefined : `expected URL to include ${JSON.stringify(action.includes)}, got ${url}` };
            }
            case 'assertCheck': {
                const r = await runCheck(page, action.check);
                return { ran: true, passed: r.passed, message: r.message };
            }
            case 'assertNoProblems': {
                const p = page.problems();
                const all = [...p.console.filter((c) => !c.startsWith('warning:')), ...p.network];
                const passed = all.length === 0;
                return { ran: true, passed, message: passed ? undefined : `page problems: ${all.slice(0, 5).join(' | ')}` };
            }
        }
    }
    catch (e) {
        return { ran: false, error: e.message };
    }
}
