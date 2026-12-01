// Root-cause variants. When a probe or the verifier reproduces a failure, one
// example proves little: a fix that handles only that example is not a fix. So the
// failing action list is varied, deterministically and with no model, to test the
// defect CLASS:
//
//   input values   whitespace-padded, whitespace-only, empty, very long, unicode and
//                  right-to-left, special characters, max and min numbers
//   repetition     the user's last action performed twice, three times
//   navigation     after a reload, after back and forward
//   environment    at 375px width, offline then online
//
// Each variant runs in its own fresh browser context inside ONE Chrome and reuses
// the failing assertion, so "fails" means the same defect appears again. The oracle
// is conservative: a variant that changes what the assertion looks for (empty input
// against an assertion that expects the typed text) is `not-comparable`, never a pass.
// Results are saved in the repro file as `variants: [{name, result}]`.
import { writeFile } from 'node:fs/promises';
import { Browser } from '../driver/index.js';
import { newBrowserContext } from '../driver/contexts.js';
import { findingKey } from './detectors.js';
import { replay } from './replay.js';
const isNumber = (t) => t.trim() !== '' && Number.isFinite(Number(t));
export const VALUE_VARIANTS = [
    { name: 'whitespace-padded', vary: (t) => `   ${t}   `, replaces: false },
    { name: 'whitespace-only', vary: () => ' \t  ', replaces: true },
    { name: 'empty', vary: () => '', replaces: true },
    { name: 'very-long', vary: (t) => t + 'A'.repeat(10000), replaces: false },
    { name: 'unicode-rtl', vary: (t) => `עברית مرحبا 😀 ${t} 👨‍👩‍👧`, replaces: false },
    { name: 'special-characters', vary: (t) => `${t} !@#$%^&*()_+-=[]{};:,.?/|~\`"'<>\\`, replaces: false },
    { name: 'max-number', vary: () => '9007199254740991', replaces: true, numeric: true },
    { name: 'min-number', vary: () => '-9007199254740991', replaces: true, numeric: true },
];
/** The variants of a repro, as runnable action lists. Pure: no browser. */
export function generateVariants(repro) {
    const actions = repro.actions;
    const asserts = repro.violations.map((v) => v.assertIndex).filter((i) => i >= 0 && i < actions.length);
    const first = asserts.length > 0 ? Math.min(...asserts) : actions.length;
    const typed = [];
    for (let i = 0; i < first; i++)
        if (actions[i].type === 'type')
            typed.push(i);
    const typedTexts = [...new Set(typed.map((i) => actions[i].text))];
    const specs = [];
    for (const v of VALUE_VARIANTS) {
        if (typed.length === 0) {
            specs.push({ name: v.name, notComparable: 'the repro types no input', actions: [], checks: [] });
            continue;
        }
        if (v.numeric && !typedTexts.some(isNumber)) {
            specs.push({ name: v.name, notComparable: 'the typed input is not a number', actions: [], checks: [] });
            continue;
        }
        const out = actions.map((a) => {
            if (a.type === 'type')
                return { ...a, text: v.numeric && !isNumber(a.text) ? a.text : v.vary(a.text) };
            return a;
        });
        const checks = [];
        for (const idx of asserts) {
            const a = actions[idx];
            if (a.type === 'assertText') {
                const hit = typedTexts.filter((t) => t !== '' && a.text.includes(t));
                if (hit.length === 0) {
                    checks.push(idx);
                    continue;
                } // an assertion that never mentions the input
                let text = a.text;
                for (const t of hit)
                    text = text.split(t).join(v.numeric && !isNumber(t) ? t : v.vary(t));
                // A variant that replaces the text can only be judged for numbers, where the new value is a real value to look for.
                if (v.replaces && !(v.numeric && hit.every(isNumber)))
                    continue;
                out[idx] = { ...a, text };
                checks.push(idx);
            }
            else
                checks.push(idx);
        }
        if (checks.length === 0 && repro.violations.length > 0) {
            specs.push({ name: v.name, notComparable: 'the failing assertion looks for the typed text, which this variant replaces', actions: [], checks: [] });
        }
        else
            specs.push({ name: v.name, actions: out, checks });
    }
    const insertAt = (name, at, extra) => ({
        name,
        actions: [...actions.slice(0, at), ...extra, ...actions.slice(at)],
        checks: asserts.map((i) => i + extra.length),
    });
    let lastUser = -1;
    for (let i = 0; i < first; i++)
        if (['click', 'dblclick', 'press'].includes(actions[i].type))
            lastUser = i;
    for (const [name, extra] of [['repeat-x2', 1], ['repeat-x3', 2]]) {
        if (lastUser < 0)
            specs.push({ name, notComparable: 'the repro has no click or key press to repeat', actions: [], checks: [] });
        else
            specs.push(insertAt(name, lastUser + 1, Array.from({ length: extra }, () => actions[lastUser])));
    }
    specs.push(insertAt('after-reload', first, [{ type: 'reload' }]));
    specs.push(insertAt('after-back-forward', first, [{ type: 'back' }, { type: 'forward' }]));
    specs.push(insertAt('width-375', first, [{ type: 'setViewport', width: 375, height: 812 }]));
    specs.push(insertAt('offline-online', first, [{ type: 'offline', on: true }, { type: 'offline', on: false }]));
    return specs;
}
/** Runs every variant of a repro. One Chrome, one fresh context per variant. */
export async function runVariants(repro, o) {
    const specs = generateVariants(repro);
    const out = [];
    const runnable = specs.some((s) => !s.notComparable);
    const browser = runnable ? await Browser.launch({ executablePath: o.chrome, waitUntil: o.waitUntil }) : undefined;
    try {
        for (const s of specs) {
            if (s.notComparable) {
                out.push({ name: s.name, result: 'not-comparable', note: s.notComparable });
                continue;
            }
            const ctx = await newBrowserContext(browser, o.waitUntil);
            try {
                const page = await ctx.newPage();
                await o.auth?.apply(page, o.baseUrl);
                const r = await replay(s.actions, page, { baseUrl: o.baseUrl });
                const replayed = new Set(r.findings.map(findingKey));
                const failed = s.checks.some((i) => r.assertionFailed.get(i) === true) || repro.detectors.some((d) => replayed.has(findingKey(d)));
                if (failed)
                    out.push({ name: s.name, result: 'fails' });
                else if (r.abortedAt !== undefined)
                    out.push({ name: s.name, result: 'error', note: `step ${r.abortedAt + 1} could not run: ${r.abortReason ?? ''}` });
                else
                    out.push({ name: s.name, result: 'passes' });
            }
            catch (e) {
                out.push({ name: s.name, result: 'error', note: e.message });
            }
            finally {
                await ctx.dispose();
            }
        }
    }
    finally {
        await browser?.close();
    }
    return out;
}
/** Runs the variants of a saved repro and writes them into its file. Returns the records. */
export async function attachVariants(path, repro, o) {
    const variants = await runVariants(repro, o);
    await writeFile(path, JSON.stringify({ ...repro, variants }, null, 2));
    return variants;
}
/** "class breadth: 3 of 9 comparable variants also fail (empty, whitespace-only, ...)". */
export function variantSummary(v) {
    const comparable = v.filter((x) => x.result === 'fails' || x.result === 'passes');
    const fails = comparable.filter((x) => x.result === 'fails').map((x) => x.name);
    return `class breadth: ${fails.length} of ${comparable.length} comparable variants also fail${fails.length > 0 ? ` (${fails.join(', ')})` : ''}`;
}
/** A fix is narrow when the exact example passes now but variants still fail. */
export function narrowFix(exampleStillFails, v) {
    const fails = v.filter((x) => x.result === 'fails').map((x) => x.name);
    return !exampleStillFails && fails.length > 0 ? `NARROW FIX: the exact example passes now, but ${fails.length} variant${fails.length === 1 ? '' : 's'} still fail (${fails.join(', ')}). The defect class is not fixed.` : undefined;
}
