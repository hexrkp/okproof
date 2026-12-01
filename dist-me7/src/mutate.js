// Mutation mode for `okproof revert-check --mutate`: small, deterministic,
// string-level mutations of the lines a change added or changed. Pure: no git,
// no files, no processes. Every scan is a single left-to-right pass; no RegExp
// is built from input. Supported: JavaScript/TypeScript-like and Python sources.
// For anything richer, run Stryker, PIT or mutmut externally and feed the
// results back as JUnit/CTRF (see docs/mutation-and-revert-check.md).
const JS_EXT = new Set(['js', 'jsx', 'ts', 'tsx', 'mjs', 'cjs', 'mts', 'cts']);
/** The language a file is mutated as, or undefined when it is not supported. */
export function langOf(path) {
    const dot = path.lastIndexOf('.');
    if (dot < 0)
        return undefined;
    const ext = path.slice(dot + 1).toLowerCase();
    if (JS_EXT.has(ext))
        return 'js';
    if (ext === 'py')
        return 'py';
    return undefined;
}
export const MAX_LINE = 400;
/** For each character: true when it is code, false inside a string or a comment. */
export function codeMask(line, lang) {
    const mask = new Array(line.length).fill(true);
    let quote = '';
    for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (quote !== '') {
            mask[i] = false;
            if (c === '\\') {
                if (i + 1 < line.length)
                    mask[i + 1] = false;
                i++;
            }
            else if (c === quote)
                quote = '';
            continue;
        }
        if (c === '"' || c === "'" || (lang === 'js' && c === '`')) {
            quote = c;
            mask[i] = false;
            continue;
        }
        if ((lang === 'js' && c === '/' && line[i + 1] === '/') || (lang === 'py' && c === '#')) {
            for (let j = i; j < line.length; j++)
                mask[j] = false;
            break;
        }
    }
    return mask;
}
/** True when ( [ { balance on the line outside strings: a one-line statement. */
function balanced(line, mask) {
    let depth = 0;
    for (let i = 0; i < line.length; i++) {
        if (!mask[i])
            continue;
        const c = line[i];
        if (c === '(' || c === '[' || c === '{')
            depth++;
        else if (c === ')' || c === ']' || c === '}') {
            depth--;
            if (depth < 0)
                return false;
        }
    }
    return depth === 0;
}
const isWordChar = (c) => c !== undefined && ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c === '_' || c === '$');
const CMP3 = { '===': '!==', '!==': '===' };
const CMP2 = { '==': '!=', '!=': '==', '<=': '>', '>=': '<' };
const CMP1 = { '<': '>=', '>': '<=' };
/** Whether the line is one we never mutate (comments, imports, decorators, directives). */
export function skipLine(line) {
    const t = line.trim();
    if (t === '' || line.length > MAX_LINE)
        return true;
    return t.startsWith('//') || t.startsWith('/*') || t.startsWith('*') || t.startsWith('#') || t.startsWith('@') || t.startsWith('import ') || t.startsWith('from ') || t.startsWith("'use ") || t.startsWith('"use ') || (t.startsWith('export ') && t.includes(' from '));
}
/** All single-change mutants of one line (no trailing newline), in left-to-right order, then the return mutants. */
export function mutateLine(line, lang) {
    if (skipLine(line))
        return [];
    const mask = codeMask(line, lang);
    const out = [];
    const seen = new Set();
    const add = (op, text) => {
        if (text !== line && !seen.has(text)) {
            seen.add(text);
            out.push({ op, text });
        }
    };
    const splice = (at, len, repl) => line.slice(0, at) + repl + line.slice(at + len);
    for (let i = 0; i < line.length; i++) {
        if (!mask[i])
            continue;
        const c = line[i];
        // Comparison operators.
        if (c === '=' || c === '!' || c === '<' || c === '>') {
            const three = line.slice(i, i + 3);
            const two = line.slice(i, i + 2);
            if (lang === 'js' && CMP3[three] !== undefined) {
                add('cmp', splice(i, 3, CMP3[three]));
                i += 2;
                continue;
            }
            if (CMP2[two] !== undefined && line[i + 2] !== '=' && !(line[i - 1] === '<' || line[i - 1] === '>' || line[i - 1] === '=' || line[i - 1] === '!')) {
                add('cmp', splice(i, 2, CMP2[two]));
                i += 1;
                continue;
            }
            if (CMP1[c] !== undefined && line[i - 1] === ' ' && line[i + 1] === ' ') {
                add('cmp', splice(i, 1, CMP1[c]));
                continue;
            }
            // Skip the whole operator so "=>" or ">>" is not read as a comparison.
            if (two === '=>' || two === '->' || two === '<<' || two === '>>')
                i += 1;
            continue;
        }
        // Booleans, as whole words.
        if (isWordChar(c) && !isWordChar(line[i - 1])) {
            let j = i;
            while (j < line.length && isWordChar(line[j]))
                j++;
            const word = line.slice(i, j);
            const flip = lang === 'js' ? (word === 'true' ? 'false' : word === 'false' ? 'true' : '') : word === 'True' ? 'False' : word === 'False' ? 'True' : '';
            if (flip !== '' && mask[i])
                add('bool', splice(i, word.length, flip));
            i = j - 1;
            continue;
        }
        // Arithmetic: " + " and " - " only, so ++, +=, unary signs and ranges are left alone.
        if ((c === '+' || c === '-') && line[i - 1] === ' ' && line[i + 1] === ' ') {
            add('arith', splice(i, 1, c === '+' ? '-' : '+'));
        }
    }
    // Return values: `return <expr>;` becomes `return undefined/null/0/'';` when the statement fits on one line.
    const t = line.trimStart();
    const indent = line.slice(0, line.length - t.length);
    if (t.startsWith('return ')) {
        let expr = t.slice(7).trimEnd();
        let semi = '';
        if (lang === 'js' && expr.endsWith(';')) {
            semi = ';';
            expr = expr.slice(0, -1).trimEnd();
        }
        const exprMask = codeMask(expr, lang);
        if (expr !== '' && balanced(expr, exprMask) && (lang === 'py' || semi === ';' || !/[,(\[{+\-*/&|?:=]$/.test(expr))) {
            const variants = lang === 'js' ? ['undefined', 'null', '0', "''"] : ['None', '0', "''"];
            for (const v of variants)
                if (v !== expr)
                    add('return', `${indent}return ${v}${semi}`);
        }
    }
    return out;
}
/** 1-based line numbers added or changed in the new file, from `git diff -U0` output. */
export function addedLineNumbers(diff) {
    const out = new Set();
    let next = 0;
    let inHunk = false;
    for (const raw of diff.split('\n')) {
        if (raw.startsWith('@@ ')) {
            const m = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw);
            inHunk = m !== null;
            next = m ? Number(m[1]) : 0;
            continue;
        }
        if (!inHunk)
            continue;
        if (raw.startsWith('+') && !raw.startsWith('+++'))
            out.add(next++);
        else if (raw.startsWith(' '))
            next++;
    }
    return out;
}
/** Every mutant of the given lines of one file's text, in line order. */
export function mutantsFor(file, source, lines, lang) {
    const all = source.split('\n');
    const out = [];
    for (const n of [...lines].sort((a, b) => a - b)) {
        const raw = all[n - 1];
        if (raw === undefined)
            continue;
        const cr = raw.endsWith('\r') ? '\r' : '';
        const line = cr ? raw.slice(0, -1) : raw;
        const perOp = new Map();
        for (const m of mutateLine(line, lang)) {
            const k = (perOp.get(m.op) ?? 0) + 1;
            perOp.set(m.op, k);
            out.push({ id: `${file}:${n}:${m.op}:${k}`, file, line: n, op: m.op, original: line, mutated: m.text + cr });
        }
    }
    return out;
}
/** The text of `source` with one mutant applied. */
export function applyMutant(source, m) {
    const all = source.split('\n');
    all[m.line - 1] = m.mutated;
    return all.join('\n');
}
/** At most `max` mutants, evenly spread over the list (deterministic). */
export function selectMutants(all, max) {
    const limit = Math.max(1, Math.floor(max));
    if (all.length <= limit)
        return all;
    const out = [];
    for (let i = 0; i < limit; i++)
        out.push(all[Math.floor((i * all.length) / limit)]);
    return out;
}
