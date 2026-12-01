// okproof verify-findings: check review findings (machine or human) against the code,
// deterministically, with no model. A finding says "src/a.ts:12 does X"; this
// answers: is that code still there, does the claim reproduce, or did the
// reviewer imagine the code?
//
//   confirmed              the quoted code still matches (at file:line, or moved), and, when
//                          a repro is given and allowed to run, it reproduces the failure
//   fixed                  the quote is gone from the file (it did exist in its history),
//                          or the repro no longer reproduces
//   false-positive-suspect the quote never existed in that file at that revision
//   outside-scope          --base given and the file is not in the pull request's diff
//   unverified             nothing to check against, or a check that could not run
//
// A repro command is only run with allowCommands (--allow-commands): a findings file is
// untrusted input and must not be able to run code by default.
import { scrubEnv } from './scrub-env.js';
import { readFile } from 'node:fs/promises';
import { lstatSync, realpathSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
export const SEVERITIES = ['low', 'medium', 'high', 'critical'];
export const DEFAULT_BLOCKING = 'high';
const MAX_QUOTE = 4000;
const MAX_FINDINGS = 500;
export const DEFAULT_COMMAND_BUDGET_MS = 30 * 60 * 1000;
const COMMAND_TIMEOUT_MS = 5 * 60 * 1000;
export const isSeverityName = (v) => SEVERITIES.includes(v);
const isSeverity = (v) => typeof v === 'string' && SEVERITIES.includes(v);
const rank = (s) => SEVERITIES.indexOf(s);
// ------------------------------------------------------------------ parsing
/** A revision goes into git: refuse empty, option-looking, or NUL/CR/LF-carrying names. */
export function isSafeRev(rev) {
    return rev !== '' && !rev.startsWith('-') && !/[\0\r\n]/.test(rev);
}
function str(v) {
    return typeof v === 'string' && v.trim() !== '' ? v : undefined;
}
function toFinding(raw, index) {
    if (raw === null || typeof raw !== 'object')
        throw new Error(`finding #${index + 1} is not an object.`);
    const o = raw;
    const id = str(o.id) ?? (typeof o.id === 'number' ? String(o.id) : undefined);
    if (!id)
        throw new Error(`finding #${index + 1} has no "id".`);
    const title = str(o.title);
    const claim = str(o.claim);
    if (!title || !claim)
        throw new Error(`finding ${id} needs a "title" and a "claim".`);
    const f = { id, title, claim };
    const file = str(o.file);
    if (file) {
        if (file.includes('\0'))
            f.problem = 'the file path contains a NUL byte.';
        else
            f.file = file;
    }
    if (o.line !== undefined) {
        const n = typeof o.line === 'string' && /^\d{1,7}$/.test(o.line) ? Number(o.line) : o.line;
        if (typeof n !== 'number' || !Number.isInteger(n) || n < 1)
            throw new Error(`finding ${id}: "line" must be a positive whole number.`);
        f.line = n;
    }
    const quote = str(o.quote);
    if (quote) {
        if (quote.includes('\0'))
            f.problem ??= 'the quote contains a NUL byte.';
        else
            f.quote = quote.length > MAX_QUOTE ? quote.slice(0, MAX_QUOTE) : quote;
    }
    if (o.severity !== undefined) {
        const s = typeof o.severity === 'string' ? o.severity.toLowerCase() : o.severity;
        if (!isSeverity(s))
            throw new Error(`finding ${id}: "severity" must be one of ${SEVERITIES.join(', ')}.`);
        f.severity = s;
    }
    const rev = o.rev === undefined ? undefined : typeof o.rev === 'string' ? o.rev : '';
    if (rev !== undefined && rev.trim() !== '') {
        if (!isSafeRev(rev))
            f.problem ??= 'the revision is not a plain branch, tag or commit name.';
        else
            f.rev = rev;
    }
    const repro = o.repro ?? (str(o.test) ? { command: o.test } : undefined);
    if (repro !== undefined) {
        if (typeof repro === 'string')
            f.repro = { command: repro };
        else if (repro !== null && typeof repro === 'object') {
            const r = repro;
            if (Array.isArray(r.actions))
                f.repro = { actions: r.actions, ...(str(r.baseUrl) ? { baseUrl: str(r.baseUrl) } : {}) };
            else if (str(r.command))
                f.repro = { command: str(r.command) };
            else
                throw new Error(`finding ${id}: "repro" needs "actions" (recorded actions) or "command".`);
        }
        else
            throw new Error(`finding ${id}: "repro" must be an object or a command string.`);
    }
    if (f.repro && 'command' in f.repro && f.repro.command.includes('\0')) {
        delete f.repro;
        f.problem ??= 'the repro command contains a NUL byte.';
    }
    return f;
}
/** The `- key: value` markdown form (docs/review-findings.md). One finding per "## id: title" heading. */
export function parseFindingsMarkdown(text) {
    const out = [];
    let cur;
    for (const line of text.split(/\r?\n/)) {
        const h = line.startsWith('#') ? line.replace(/^#+\s*/, '') : undefined;
        if (h !== undefined && line.startsWith('##')) {
            const colon = h.indexOf(':');
            cur = colon === -1 ? { id: h.trim(), title: h.trim() } : { id: h.slice(0, colon).trim(), title: h.slice(colon + 1).trim() };
            out.push(cur);
            continue;
        }
        if (!cur)
            continue;
        const m = /^\s*[-*]\s+([A-Za-z]+):\s*(.*)$/.exec(line);
        if (!m)
            continue;
        const key = m[1].toLowerCase();
        let value = m[2].trim();
        if (value.length >= 2 && value.startsWith('`') && value.endsWith('`'))
            value = value.slice(1, -1);
        if (key === 'quote' && cur.quote !== undefined)
            cur.quote = `${cur.quote}\n${value}`;
        else
            cur[key] = value;
    }
    return out;
}
/** Reads findings from JSON (an array, or {findings: [...]}) or from the markdown form. Throws a plain message on a bad file. */
export function parseFindings(text, file = '') {
    const t = text.trimStart();
    let raw;
    if (t.startsWith('[') || t.startsWith('{')) {
        try {
            raw = JSON.parse(text);
        }
        catch (e) {
            throw new Error(`${file || 'findings'} is not valid JSON: ${e.message}`);
        }
        if (raw !== null && typeof raw === 'object' && !Array.isArray(raw))
            raw = raw.findings;
    }
    else
        raw = parseFindingsMarkdown(text);
    if (!Array.isArray(raw))
        throw new Error(`${file || 'findings'}: expected a list of findings (a JSON array, {"findings": [...]}, or "## id: title" sections).`);
    if (raw.length > MAX_FINDINGS)
        throw new Error(`${file || 'findings'} has ${raw.length} findings; the limit is ${MAX_FINDINGS}.`);
    const seen = new Set();
    return raw.map((r, i) => {
        const f = toFinding(r, i);
        if (seen.has(f.id))
            throw new Error(`finding id ${f.id} appears twice.`);
        seen.add(f.id);
        return f;
    });
}
// ------------------------------------------------------------------ checking
/** Runs git with an argument array (never a shell). */
function git(cwd, args) {
    try {
        const r = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
        return { ok: r.status === 0, out: r.stdout ?? '' };
    }
    catch {
        return { ok: false, out: '' };
    }
}
const collapse = (s) => s.trim().split(/\s+/).join(' ');
function quoteLines(quote) {
    return quote.split(/\r?\n/).map(collapse).filter((l) => l !== '');
}
/** Where the quote's lines start in `content` (1-based), preferring a start near `line`. Linear in the file size per candidate. */
export function findQuote(content, quote, line, fuzz = 5) {
    const want = quoteLines(quote);
    if (want.length === 0)
        return { nearLine: false };
    const have = content.split(/\r?\n/).map(collapse);
    const starts = [];
    for (let i = 0; i < have.length; i++) {
        if (have[i] !== want[0] && !(want.length === 1 && have[i].includes(want[0])))
            continue;
        // The quote's remaining lines must follow, ignoring blank lines in the file.
        let j = i + 1;
        let k = 1;
        while (k < want.length && j < have.length) {
            if (have[j] === '') {
                j++;
                continue;
            }
            if (have[j] !== want[k])
                break;
            j++;
            k++;
        }
        if (k === want.length)
            starts.push(i + 1);
    }
    if (starts.length === 0)
        return { nearLine: false };
    if (line !== undefined) {
        const near = starts.find((s) => Math.abs(s - line) <= fuzz);
        if (near !== undefined)
            return { at: near, nearLine: true };
    }
    return { at: starts[0], nearLine: false };
}
const escapes = (rel) => rel === '' || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel);
function insideRepo(cwd, file) {
    const abs = resolve(cwd, file);
    return escapes(relative(resolve(cwd), abs)) ? undefined : abs;
}
/**
 * Lexical and real-path confinement. A symlink leaf is refused, and so is any path whose real location is outside the
 * repository. A missing target is confined through its nearest existing parent (readFile then simply finds nothing).
 */
function confine(cwd, file) {
    const abs = insideRepo(cwd, file);
    if (!abs)
        return { reason: `${file} is outside the repository.` };
    try {
        const root = realpathSync(resolve(cwd));
        let probe = abs;
        for (;;) {
            let st;
            try {
                st = lstatSync(probe);
            }
            catch (e) {
                const code = e.code;
                if (code !== 'ENOENT' && code !== 'ENOTDIR')
                    throw e;
                const up = dirname(probe);
                if (up === probe)
                    return { reason: `${file} is outside the repository.` };
                probe = up;
                continue;
            }
            if (probe === abs && st.isSymbolicLink())
                return { reason: `${file} is a symbolic link, which is treated as outside the repository.` };
            const real = realpathSync(probe);
            if (real !== root && escapes(relative(root, real)))
                return { reason: `${file} resolves to a location outside the repository.` };
            return { abs };
        }
    }
    catch {
        return { reason: `${file} could not be checked and is treated as outside the repository.` };
    }
}
export { scrubEnv };
const toPosix = (p) => p.replace(/\\/g, '/');
function defaultRunCommand(command, cwd, timeoutMs = COMMAND_TIMEOUT_MS) {
    try {
        const r = spawnSync(command, { cwd, shell: true, encoding: 'utf8', timeout: Math.min(COMMAND_TIMEOUT_MS, Math.max(1, timeoutMs)), maxBuffer: 16 * 1024 * 1024, env: scrubEnv(process.env) });
        return { status: r.status, output: `${r.stdout ?? ''}${r.stderr ?? ''}`.trim().slice(-600) };
    }
    catch {
        return { status: null, output: '' };
    }
}
/** The commit a revision names, as a full hex id; undefined when it is unsafe or does not resolve. */
function resolveRev(cwd, rev) {
    if (!isSafeRev(rev))
        return undefined;
    const spec = `${rev}^{commit}`;
    // --end-of-options needs git 2.24; an older git rejects it, and then the (non-dash) spec is passed without it.
    let r = git(cwd, ['rev-parse', '--verify', '--quiet', '--end-of-options', spec]);
    if (!r.ok)
        r = git(cwd, ['rev-parse', '--verify', '--quiet', spec]);
    const id = r.out.trim();
    return r.ok && /^[0-9a-f]{40,64}$/.test(id) ? id : undefined;
}
/** Did the quoted text ever exist in `file`, at `rev` when given, else anywhere in its history? undefined: git cannot say. */
function existedBefore(cwd, file, quote, rev) {
    if (git(cwd, ['rev-parse', '--git-dir']).ok === false)
        return undefined;
    const path = toPosix(file);
    if (rev) {
        const id = resolveRev(cwd, rev);
        if (!id)
            return undefined;
        const shown = git(cwd, ['show', `${id}:${path}`]);
        return shown.ok ? findQuote(shown.out, quote).at !== undefined : false;
    }
    const lines = quoteLines(quote);
    // Pickaxe on the longest line: a literal, whitespace-exact search of every change to the file.
    const needle = [...lines].sort((a, b) => b.length - a.length)[0];
    const log = git(cwd, ['log', '--all', '--format=%h', '-n', '1', '-S', needle, '--', path]);
    if (!log.ok)
        return undefined;
    return log.out.trim() !== '';
}
async function reproVerdict(f, o, cwd, budget) {
    const r = f.repro;
    if (!r)
        return { note: '' };
    if ('command' in r) {
        if (!o.allowCommands)
            return { note: `its repro command was not run (pass --allow-commands to run commands from a findings file)` };
        if (budget.spent >= budget.total)
            return { note: 'the time budget for repro commands in this run was spent, so this command was not run' };
        const now = o.now ?? Date.now;
        const t0 = now();
        const run = (o.runCommand ?? defaultRunCommand)(r.command, cwd, budget.total - budget.spent);
        budget.spent += Math.max(0, now() - t0);
        if (run.status === null)
            return { note: `its repro command could not run or timed out` };
        return run.status !== 0 ? { reproduced: true, note: `the repro command still fails (exit ${run.status})` } : { reproduced: false, note: 'the repro command passes now' };
    }
    const baseUrl = r.baseUrl ?? o.url;
    if (!baseUrl)
        return { note: 'its recorded actions need an app URL (--url or repro.baseUrl)' };
    const replay = o.replayActions;
    if (!replay)
        return { note: 'replaying recorded actions is not available here' };
    const res = await replay(r.actions, baseUrl);
    if (res.assertions === 0)
        return { note: 'its recorded actions contain no assertion, so replaying them proves nothing' };
    return res.failed > 0 ? { reproduced: true, note: `${res.failed} of ${res.assertions} recorded assertions still fail` } : { reproduced: false, note: 'every recorded assertion passes now' };
}
let diffCache;
function diffFiles(cwd, base) {
    const key = `${cwd}\0${base}`;
    if (diffCache?.key === key)
        return diffCache.files;
    // -z: git prints a path with non-ASCII characters quoted otherwise, and a finding's plain file name would never match it.
    const r = git(cwd, ['diff', '--name-only', '-z', `${base}...HEAD`]);
    const files = r.ok ? new Set(r.out.split('\0').filter(Boolean).map(toPosix)) : undefined;
    diffCache = { key, files };
    return files;
}
/** A base ref goes into `git diff <base>...HEAD`: refuse anything git could read as an option (for example --output=<file>). */
export function assertSafeBase(base) {
    if (base === '' || base.startsWith('-') || base.includes('\0') || base.includes('\n')) {
        throw new Error(`Invalid base ref "${base.slice(0, 40)}": give a branch, tag or commit, for example origin/main.`);
    }
}
export async function verifyFindings(findings, o = {}) {
    if (o.base !== undefined)
        assertSafeBase(o.base);
    const cwd = resolve(o.cwd ?? '.');
    const fuzz = o.fuzz ?? 5;
    const budget = { spent: 0, total: o.commandBudgetMs ?? DEFAULT_COMMAND_BUDGET_MS };
    const out = [];
    for (const f of findings) {
        const base = { id: f.id, title: f.title, severity: f.severity ?? 'medium', ...(f.file ? { file: f.file } : {}), ...(f.line ? { line: f.line } : {}) };
        const done = (verdict, reason) => void out.push({ ...base, verdict, reason });
        if (f.problem) {
            done('unverified', `${f.problem[0].toUpperCase()}${f.problem.slice(1)} The finding was not checked.`);
            continue;
        }
        if (f.rev !== undefined && !isSafeRev(f.rev)) {
            done('unverified', 'the revision is not a plain branch, tag or commit name, so it was not used.');
            continue;
        }
        if ((f.file !== undefined && f.file.includes('\0')) || (f.quote !== undefined && f.quote.includes('\0'))) {
            done('unverified', 'the file or quote contains a NUL byte, so the finding was not checked.');
            continue;
        }
        // Scope first: a finding about code the pull request did not touch is not this PR's to fix.
        if (o.base && f.file) {
            const files = diffFiles(cwd, o.base);
            if (files && !files.has(toPosix(f.file).replace(/^\.\//, ''))) {
                done('outside-scope', `${f.file} is not in the diff against ${o.base}.`);
                continue;
            }
        }
        let quoteState = 'none';
        let where = '';
        if (f.quote) {
            if (!f.file) {
                done('unverified', 'the finding quotes code but names no file.');
                continue;
            }
            const { abs, reason: outside } = confine(cwd, f.file);
            if (!abs) {
                done('unverified', outside ?? `${f.file} is outside the repository.`);
                continue;
            }
            let content;
            try {
                content = await readFile(abs, 'utf8');
            }
            catch {
                content = undefined;
            }
            const hit = content === undefined ? undefined : findQuote(content, f.quote, f.line, fuzz);
            if (hit?.at !== undefined) {
                quoteState = hit.nearLine || f.line === undefined ? 'present' : 'moved';
                // A quote that exists now but was not in the revision the review names was not what the reviewer saw.
                if (f.rev) {
                    const was = existedBefore(cwd, f.file, f.quote, f.rev);
                    if (was === false) {
                        done('false-positive-suspect', `the quoted code is in ${f.file} now but was not there at ${f.rev}, the revision the review names.`);
                        continue;
                    }
                    if (was === undefined) {
                        done('unverified', `the revision ${f.rev} could not be resolved to a commit, so the quote could not be checked against it.`);
                        continue;
                    }
                }
                where = ` at ${f.file}:${hit.at}${quoteState === 'moved' ? ` (the finding said line ${f.line})` : ''}`;
            }
            else {
                const existed = existedBefore(cwd, f.file, f.quote, f.rev);
                quoteState = existed === undefined ? 'unknown' : existed ? 'gone' : 'never';
            }
        }
        if (quoteState === 'never') {
            done('false-positive-suspect', `the quoted code never appears in ${f.file}${f.rev ? ` at ${f.rev}` : ' in its history'}, so the reviewer may have misread or invented it.`);
            continue;
        }
        if (quoteState === 'gone') {
            done('fixed', `the quoted code is no longer in ${f.file}.`);
            continue;
        }
        if (quoteState === 'unknown') {
            done('unverified', `the quoted code is not in ${f.file} now and git history is not available to say whether it ever was.`);
            continue;
        }
        if (f.repro) {
            const r = await reproVerdict(f, o, cwd, budget);
            if (r.reproduced === true)
                done('confirmed', `${quoteState === 'none' ? '' : `the quoted code is present${where}, and `}${r.note}.`);
            else if (r.reproduced === false)
                done('fixed', `${r.note}${quoteState === 'none' ? '' : ` (the quoted code is still present${where})`}.`);
            else
                done('unverified', `${quoteState === 'none' ? '' : `the quoted code is present${where}, but `}${r.note}.`);
            continue;
        }
        if (quoteState === 'present' || quoteState === 'moved') {
            done('confirmed', `the quoted code is still present${where}. No repro was given, so the claim itself was not run.`);
            continue;
        }
        done('unverified', 'no quote and no repro to check the claim against.');
    }
    return out;
}
export const isBlocking = (r, threshold = DEFAULT_BLOCKING) => r.verdict === 'confirmed' && rank(r.severity) >= rank(threshold);
export function renderFindingsJson(results, threshold = DEFAULT_BLOCKING) {
    return JSON.stringify({ version: 1, blockingSeverity: threshold, blocking: results.filter((r) => isBlocking(r, threshold)).map((r) => r.id), results }, null, 2);
}
/** Makes untrusted text safe inside a markdown table cell or line: no HTML, links, images, mentions, code spans or control characters. */
export function mdSafe(s) {
    let out = '';
    for (const ch of s) {
        const c = ch.codePointAt(0);
        // C0 (newline and tab become a space), DEL, C1, line/paragraph separators, bidi controls and zero-width characters.
        if (c < 0x20 || (c >= 0x7f && c <= 0x9f) || c === 0x2028 || c === 0x2029 || (c >= 0x202a && c <= 0x202e) || (c >= 0x2066 && c <= 0x2069) || (c >= 0x200b && c <= 0x200f) || c === 0xfeff) {
            out += c === 0x09 || c === 0x0a || c === 0x0d || c === 0x2028 || c === 0x2029 ? ' ' : '';
            continue;
        }
        switch (ch) {
            case '\\':
                out += '\\\\';
                break;
            case '|':
                out += '\\|';
                break;
            case '&':
                out += '&amp;';
                break;
            case '<':
                out += '&lt;';
                break;
            case '>':
                out += '&gt;';
                break;
            case '[':
                out += '\\[';
                break;
            case ']':
                out += '\\]';
                break;
            case '`':
                out += '\\`';
                break;
            case '@':
                out += '&#64;';
                break;
            default: out += ch;
        }
    }
    return out;
}
const cell = mdSafe;
export function renderFindingsMarkdown(results, threshold = DEFAULT_BLOCKING) {
    const counts = new Map();
    for (const r of results)
        counts.set(r.verdict, (counts.get(r.verdict) ?? 0) + 1);
    const blocking = results.filter((r) => isBlocking(r, threshold));
    const lines = [
        '### okproof · review findings',
        '',
        `${results.length} finding${results.length === 1 ? '' : 's'}: ${[...counts].map(([v, n]) => `${n} ${v}`).join(' · ') || 'none'}. ${blocking.length > 0 ? `**${blocking.length} blocking** (confirmed, ${threshold} or above): ${blocking.map((r) => mdSafe(r.id)).join(', ')}.` : `No confirmed finding at ${threshold} or above.`}`,
        '',
        '| Finding | Severity | Verdict | Why |',
        '| --- | --- | --- | --- |',
        ...results.map((r) => `| ${cell(`${r.id} ${r.title}`)} | ${cell(r.severity)} | ${cell(r.verdict)} | ${cell(r.reason)} |`),
        '',
        'Verdicts are deterministic, with no model: confirmed (code still matches, repro still fails) · fixed · false-positive-suspect (quote never existed) · outside-scope (not in the PR diff) · unverified.',
    ];
    return lines.join('\n') + '\n';
}
