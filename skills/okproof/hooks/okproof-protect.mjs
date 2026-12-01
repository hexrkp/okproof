// okproof PreToolUse hook (written by `okproof init --hooks`). Plain Node, no dependencies.
//
// Blocks Edit, Write, MultiEdit and NotebookEdit on files inside a .okproof/ folder (the proof files), so an
// agent cannot make a failing check pass by rewriting the criteria. Exit 2 with a message on stderr blocks.
// Set OKPROOF_ALLOW_PROOF_EDIT=1 in the environment that starts Claude Code to allow such an edit.
// A custom proof folder: set OKPROOF_PROOF_DIRS=dir1,dir2 (relative to the project root) and those folders are
// protected as well as any folder named .okproof.
//
// Path tricks handled: ".." segments, upper/lower case, trailing dots and spaces on a segment (Windows ignores
// them), NTFS stream suffixes (::$DATA, ::$INDEX_ALLOCATION), 8.3 short names and symbolic links (the longest
// existing part of the path is resolved with realpath).
//
// It allows (exit 0) whenever it is unsure: unreadable input, another tool, no file path, a path outside the project.
// Limits: only the four edit tools; a shell command such as `sed -i`, `echo > file` or `rm -rf .okproof` is not
// covered, and a link created after this check runs is not seen. Keep .okproof/ under CODEOWNERS and keep CI as the real check.
//
// To remove: delete this file and the okproof "PreToolUse" entry in .claude/settings.json.
import { readFileSync, realpathSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);

function allow() {
  process.exit(0);
}

if (process.env.OKPROOF_ALLOW_PROOF_EDIT === '1') allow();

let input;
try {
  input = JSON.parse(readFileSync(0, 'utf8'));
} catch {
  allow();
}
if (input === null || typeof input !== 'object') allow();
if (!EDIT_TOOLS.has(input.tool_name)) allow();
const toolInput = input.tool_input && typeof input.tool_input === 'object' ? input.tool_input : {};
const files = [toolInput.file_path, toolInput.notebook_path, toolInput.path].filter((f) => typeof f === 'string' && f !== '');
if (files.length === 0) allow();

function realOf(p) {
  try {
    return realpathSync.native(p);
  } catch {
    return undefined;
  }
}

/** Resolves symbolic links and 8.3 names in the longest existing prefix of `abs`; the rest is kept as written. */
function realPath(abs) {
  let prefix = abs;
  let rest = '';
  for (;;) {
    const real = realOf(prefix);
    if (real !== undefined) return rest === '' ? real : join(real, rest);
    const up = dirname(prefix);
    if (up === prefix) return abs;
    rest = rest === '' ? prefix.slice(up.length).replace(/^[\\/]+/, '') : join(prefix.slice(up.length).replace(/^[\\/]+/, ''), rest);
    prefix = up;
  }
}

/** One path segment as the file system sees it: no stream suffix, no trailing dots or spaces, lower case. */
function normSegment(seg) {
  let s = seg;
  const colon = s.indexOf(':');
  const changed = { v: false };
  if (colon !== -1) {
    s = s.slice(0, colon);
    changed.v = true;
  }
  let end = s.length;
  while (end > 0 && (s[end - 1] === '.' || s[end - 1] === ' ')) end -= 1;
  if (end !== s.length) {
    s = s.slice(0, end);
    changed.v = true;
  }
  return { name: s.toLowerCase(), changed: changed.v };
}

const root = resolve(process.env.CLAUDE_PROJECT_DIR || (typeof input.cwd === 'string' && input.cwd) || process.cwd());
const realRoot = realOf(root) ?? root;

// Extra proof folders, as lists of normalised segments. Absolute entries and ".." are ignored.
const extra = [];
for (const entry of (process.env.OKPROOF_PROOF_DIRS || '').split(',')) {
  const trimmed = entry.trim();
  if (trimmed === '' || isAbsolute(trimmed) || /^[A-Za-z]:/.test(trimmed)) continue;
  const segs = trimmed.split(/[\\/]/).filter((s) => s !== '' && s !== '.');
  if (segs.length === 0 || segs.includes('..')) continue;
  extra.push(segs.map((s) => normSegment(s).name));
}

/** True when `abs` (inside `base`) is in a protected folder. */
function protectedUnder(base, abs) {
  const rel = relative(base, abs);
  if (rel === '' || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) return false;
  const parts = rel.split(sep).map(normSegment);
  const last = parts.length - 1;
  if (parts.some((p, i) => p.name === '.okproof' && (i < last || p.changed))) return true;
  return extra.some((dirSegs) => dirSegs.length <= parts.length && dirSegs.every((s, i) => parts[i].name === s && (i < dirSegs.length - 1 || last > i || parts[i].changed)));
}

let blocked;
for (const file of files) {
  const abs = resolve(root, file);
  if (protectedUnder(root, abs) || protectedUnder(realRoot, realPath(abs))) {
    blocked = file;
    break;
  }
}
if (blocked !== undefined) {
  process.stderr.write(
    `okproof: blocked. ${blocked} is inside a proof folder (.okproof/), the proof files that define "done". ` +
      'Do not change the criteria to make a check pass. If a criterion is wrong, tell the user and let them change it ' +
      '(they can set OKPROOF_ALLOW_PROOF_EDIT=1 when starting Claude Code).\n',
  );
  process.exit(2);
}
allow();
