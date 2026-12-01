// Case tables as criteria. QA teams often keep cases and findings as a markdown table
// (ID | Case | Expected) instead of checkboxes. `okproof sync --table` turns the rows of one
// table into criteria whose stable id is the case id, so a test tagged [okproof:142.s1] keeps
// pointing at case S1 whatever happens to the order of the rows.
//
// Rows and cells are split with plain string code; the only patterns used are fixed, non-backtracking ones.
/** Number of backslashes directly before index `end` (exclusive). */
function backslashesBefore(s, end) {
    let n = 0;
    while (end - 1 - n >= 0 && s[end - 1 - n] === '\\')
        n++;
    return n;
}
/**
 * Splits one table row into trimmed cells. As in GitHub Flavored Markdown the outer pipes are optional, `\|` is a
 * literal pipe inside a cell, and `\\` is a literal backslash (so a `|` after two backslashes is a delimiter again).
 * A line with no pipe is not a row.
 */
export function splitRow(line) {
    let s = line.trim();
    if (!s.includes('|'))
        return undefined;
    if (s.startsWith('|'))
        s = s.slice(1);
    if (s.endsWith('|') && backslashesBefore(s, s.length - 1) % 2 === 0)
        s = s.slice(0, -1);
    const cells = [];
    let cur = '';
    for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        const next = s[i + 1];
        if (ch === '\\' && next === '|') {
            cur += '|';
            i++;
        }
        else if (ch === '\\' && next === '\\') {
            cur += '\\';
            i++;
        }
        else if (ch === '|') {
            cells.push(cur.trim());
            cur = '';
        }
        else
            cur += ch;
    }
    cells.push(cur.trim());
    return cells;
}
function isSeparator(cells) {
    return cells.length > 0 && cells.every((c) => c.length > 0 && [...c].every((ch) => ch === '-' || ch === ':' || ch === ' ') && c.includes('-'));
}
/**
 * A case id as a stable criterion id: lower case letters, digits and hyphens. An id that is only digits gets a
 * `case-` prefix, because a numeric stable id could be mistaken for a position and is refused by the proof parser.
 * Undefined when nothing usable is left.
 */
export function caseIdToStableId(raw) {
    let out = '';
    let lastHyphen = true;
    for (const ch of raw.trim().toLowerCase()) {
        const ok = (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9');
        if (ok) {
            out += ch;
            lastHyphen = false;
        }
        else if (!lastHyphen) {
            out += '-';
            lastHyphen = true;
        }
    }
    while (out.endsWith('-'))
        out = out.slice(0, -1);
    if (out === '')
        return undefined;
    return [...out].every((ch) => ch >= '0' && ch <= '9') ? `case-${out}` : out;
}
/** The text of an ATX heading line, or undefined. A closing run of `#` only counts when a space precedes it ("C#" stays "C#"). */
function headingText(line) {
    let i = 0;
    while (i < 3 && line[i] === ' ')
        i++;
    const start = i;
    while (line[i] === '#')
        i++;
    const level = i - start;
    if (level < 1 || level > 6 || (line[i] !== ' ' && line[i] !== '\t'))
        return undefined;
    let text = line.slice(i).trim();
    let end = text.length;
    while (end > 0 && text[end - 1] === '#')
        end--;
    if (end < text.length && (end === 0 || text[end - 1] === ' ' || text[end - 1] === '\t'))
        text = text.slice(0, end).trimEnd();
    return text.replace(/\*\*|__/g, '').replace(/:$/, '').trim();
}
/** A fence marker line: up to 3 spaces, then 3 or more backticks or tildes. */
function fenceMarker(line) {
    let i = 0;
    while (i < 3 && line[i] === ' ')
        i++;
    const ch = line[i];
    if (ch !== '`' && ch !== '~')
        return undefined;
    let n = 0;
    while (line[i + n] === ch)
        n++;
    return n >= 3 ? { ch, len: n } : undefined;
}
/**
 * For each line: true when it is a fence marker or inside a fenced code block. A fence closes only with the same
 * character, at least as many of them, and nothing else on the line (as in CommonMark); an unclosed fence runs to the end.
 */
export function fenceMask(lines) {
    const mask = [];
    let open;
    for (const line of lines) {
        const m = fenceMarker(line);
        if (open) {
            mask.push(true);
            if (m && m.ch === open.ch && m.len >= open.len && line.trim() === m.ch.repeat(m.len))
                open = undefined;
        }
        else if (m) {
            mask.push(true);
            open = m;
        }
        else
            mask.push(false);
    }
    return mask;
}
/**
 * The criteria in one table, as the checkbox lines `okproof sync` already understands:
 * `- [ ] {#<case id>} <text>`. Throws a plain message when the table or a column is missing,
 * or two rows share an id. Headings and tables inside code fences are ignored.
 */
export function tableCriteriaBody(body, spec) {
    const lines = body.split(/\r?\n/);
    const fenced = fenceMask(lines);
    let at = 0;
    if (spec.heading !== undefined) {
        const want = spec.heading.trim().toLowerCase();
        const h = lines.findIndex((l, i) => !fenced[i] && headingText(l)?.toLowerCase() === want);
        if (h < 0)
            throw new Error(`No heading "${spec.heading}" in the issue.`);
        at = h + 1;
    }
    for (let i = at; i < lines.length; i++) {
        if (fenced[i])
            continue;
        const line = lines[i];
        // A new heading ends the search when a heading was asked for.
        if (spec.heading !== undefined && headingText(line) !== undefined)
            break;
        const header = splitRow(line);
        const sep = i + 1 < lines.length && !fenced[i + 1] ? splitRow(lines[i + 1]) : undefined;
        if (!header || !sep || !isSeparator(sep))
            continue;
        const idx = header.findIndex((c) => c.toLowerCase() === spec.idCol.trim().toLowerCase());
        const txt = header.findIndex((c) => c.toLowerCase() === spec.textCol.trim().toLowerCase());
        if (idx < 0)
            throw new Error(`The table has no "${spec.idCol}" column (it has: ${header.join(', ')}).`);
        if (txt < 0)
            throw new Error(`The table has no "${spec.textCol}" column (it has: ${header.join(', ')}).`);
        const out = [];
        const seen = new Set();
        for (let r = i + 2; r < lines.length && !fenced[r]; r++) {
            const cells = splitRow(lines[r]);
            if (!cells)
                break;
            const id = caseIdToStableId(cells[idx] ?? '');
            const text = (cells[txt] ?? '').replace(/\s+/g, ' ').trim();
            if (id === undefined || text === '')
                continue; // an empty row is not a case
            if (seen.has(id))
                throw new Error(`Two rows share the case id "${cells[idx]}" (stable id "${id}"). Each case needs its own id.`);
            seen.add(id);
            out.push(`- [ ] {#${id}} ${text}`);
        }
        if (out.length === 0)
            throw new Error('The table has no usable rows (each needs an id and text).');
        return out.join('\n') + '\n';
    }
    throw new Error(spec.heading === undefined ? 'No markdown table found in the issue.' : `No markdown table under "${spec.heading}" in the issue.`);
}
