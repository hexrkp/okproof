// Case tables as criteria. QA teams often keep cases and findings as a markdown table
// (ID | Case | Expected) instead of checkboxes. `okproof sync --table` turns the rows of one
// table into criteria whose stable id is the case id, so a test tagged [okproof:142.s1] keeps
// pointing at case S1 whatever happens to the order of the rows.
//
// Rows and cells are split with plain string code; the only patterns used are fixed, non-backtracking ones.

export interface TableSpec {
  /** Only the first table under a heading with this text (case-insensitive). Absent: the first table in the body. */
  heading?: string;
  /** Header text of the column holding the case id (case-insensitive). */
  idCol: string;
  /** Header text of the column holding the criterion text. */
  textCol: string;
}

/** Splits one table row into trimmed cells; a backslash-escaped pipe stays inside its cell. */
export function splitRow(line: string): string[] | undefined {
  let s = line.trim();
  if (!s.startsWith('|')) return undefined;
  s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const cells: string[] = [];
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    if (ch === '\\' && s[i + 1] === '|') {
      cur += '|';
      i++;
    } else if (ch === '|') {
      cells.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  cells.push(cur.trim());
  return cells;
}

function isSeparator(cells: string[]): boolean {
  return cells.length > 0 && cells.every((c) => c.length > 0 && [...c].every((ch) => ch === '-' || ch === ':' || ch === ' ') && c.includes('-'));
}

/** A case id as a stable criterion id: lower case letters, digits and hyphens. Undefined when nothing usable is left. */
export function caseIdToStableId(raw: string): string | undefined {
  let out = '';
  let lastHyphen = true;
  for (const ch of raw.trim().toLowerCase()) {
    const ok = (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9');
    if (ok) {
      out += ch;
      lastHyphen = false;
    } else if (!lastHyphen) {
      out += '-';
      lastHyphen = true;
    }
  }
  while (out.endsWith('-')) out = out.slice(0, -1);
  return out === '' ? undefined : out;
}

function headingText(line: string): string | undefined {
  let i = 0;
  while (i < 3 && line[i] === ' ') i++;
  const start = i;
  while (line[i] === '#') i++;
  const level = i - start;
  if (level < 1 || level > 6 || (line[i] !== ' ' && line[i] !== '\t')) return undefined;
  let text = line.slice(i).trim();
  while (text.endsWith('#')) text = text.slice(0, -1).trimEnd();
  return text.replace(/\*\*|__/g, '').replace(/:$/, '').trim();
}

/**
 * The criteria in one table, as the checkbox lines `okproof sync` already understands:
 * `- [ ] {#<case id>} <text>`. Throws a plain message when the table or a column is missing,
 * or two rows share an id.
 */
export function tableCriteriaBody(body: string, spec: TableSpec): string {
  const lines = body.split(/\r?\n/);
  let at = 0;
  if (spec.heading !== undefined) {
    const want = spec.heading.trim().toLowerCase();
    const h = lines.findIndex((l) => headingText(l)?.toLowerCase() === want);
    if (h < 0) throw new Error(`No heading "${spec.heading}" in the issue.`);
    at = h + 1;
  }
  let fence = false;
  for (let i = at; i < lines.length; i++) {
    const line = lines[i]!;
    if (line.trimStart().startsWith('```') || line.trimStart().startsWith('~~~')) {
      fence = !fence;
      continue;
    }
    if (fence) continue;
    // A new heading ends the search when a heading was asked for.
    if (spec.heading !== undefined && headingText(line) !== undefined) break;
    const header = splitRow(line);
    const sep = i + 1 < lines.length ? splitRow(lines[i + 1]!) : undefined;
    if (!header || !sep || !isSeparator(sep)) continue;
    const idx = header.findIndex((c) => c.toLowerCase() === spec.idCol.trim().toLowerCase());
    const txt = header.findIndex((c) => c.toLowerCase() === spec.textCol.trim().toLowerCase());
    if (idx < 0) throw new Error(`The table has no "${spec.idCol}" column (it has: ${header.join(', ')}).`);
    if (txt < 0) throw new Error(`The table has no "${spec.textCol}" column (it has: ${header.join(', ')}).`);
    const out: string[] = [];
    const seen = new Set<string>();
    for (let r = i + 2; r < lines.length; r++) {
      const cells = splitRow(lines[r]!);
      if (!cells) break;
      const id = caseIdToStableId(cells[idx] ?? '');
      const text = (cells[txt] ?? '').replace(/\s+/g, ' ').trim();
      if (id === undefined || text === '') continue; // an empty row is not a case
      if (seen.has(id)) throw new Error(`Two rows share the case id "${cells[idx]}" (stable id "${id}"). Each case needs its own id.`);
      seen.add(id);
      out.push(`- [ ] {#${id}} ${text}`);
    }
    if (out.length === 0) throw new Error('The table has no usable rows (each needs an id and text).');
    return out.join('\n') + '\n';
  }
  throw new Error(spec.heading === undefined ? 'No markdown table found in the issue.' : `No markdown table under "${spec.heading}" in the issue.`);
}
