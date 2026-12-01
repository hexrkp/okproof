// Test-tampering check: what did this pull request do to the tests?
//
// The gate asks whether each criterion is backed by a passing test that made an assertion. A pull request can
// make that true without proving anything by changing the tests: deleting one, adding .skip or .only, regenerating
// a snapshot, or ending the test run early with process.exit(0). This module reads the diff against the base and
// reports those changes. It is a heuristic on the diff, not a proof: it says "a reviewer should look", and a
// reviewer can allow a change on purpose. Plain string code only (no pattern is built from the input), so a hostile
// diff cannot make it slow. No model, no network.
import { changedFiles, git, isTestFile } from './worktree.js';

export type TamperKind = 'test-removed' | 'skip-added' | 'only-added' | 'snapshot-changed' | 'exit-shortcut' | 'assertions-removed' | 'too-many-files';

export interface TamperFinding {
  kind: TamperKind;
  /** error: fails the gate unless a reviewer allows it. warn: shown, never fails. */
  severity: 'error' | 'warn';
  file: string;
  line?: number;
  text: string;
}

export const TEST_CHANGE_OVERRIDE_LABEL = 'okproof-test-change';

/** The most findings listed; the count of the rest is reported. */
const MAX_FINDINGS = 200;
const MAX_TEST_FILES = 500;

// ------------------------------------------------------------------ diff parsing

export interface DiffLine {
  line: number;
  text: string;
}

export interface FileDiff {
  /** The path at HEAD, or at the base for a deleted file. */
  path: string;
  added: boolean;
  deleted: boolean;
  removed: DiffLine[];
  addedLines: DiffLine[];
}

function stripPathPrefix(p: string): string {
  const tab = p.indexOf('\t');
  const clean = tab >= 0 ? p.slice(0, tab) : p;
  return clean.startsWith('a/') || clean.startsWith('b/') ? clean.slice(2) : clean;
}

/** Parses the output of `git diff -U0`. Content lines are told from headers by counting the hunk's lines. */
export function parseDiff(text: string): FileDiff[] {
  const out: FileDiff[] = [];
  let cur: FileDiff | undefined;
  let oldPath = '';
  let oldLeft = 0;
  let newLeft = 0;
  let oldLine = 0;
  let newLine = 0;
  for (const raw of text.split('\n')) {
    if (oldLeft > 0 || newLeft > 0) {
      if (raw.startsWith('-') && oldLeft > 0) {
        cur?.removed.push({ line: oldLine++, text: raw.slice(1) });
        oldLeft--;
        continue;
      }
      if (raw.startsWith('+') && newLeft > 0) {
        cur?.addedLines.push({ line: newLine++, text: raw.slice(1) });
        newLeft--;
        continue;
      }
      if (raw.startsWith('\\')) continue; // "\ No newline at end of file"
      oldLeft = 0;
      newLeft = 0; // a malformed hunk: stop trusting the counts
    }
    if (raw.startsWith('diff --git ')) {
      cur = { path: '', added: false, deleted: false, removed: [], addedLines: [] };
      out.push(cur);
      oldPath = '';
    } else if (!cur) {
      continue;
    } else if (raw.startsWith('new file mode')) cur.added = true;
    else if (raw.startsWith('deleted file mode')) cur.deleted = true;
    else if (raw.startsWith('--- ')) oldPath = raw.slice(4) === '/dev/null' ? '' : stripPathPrefix(raw.slice(4));
    else if (raw.startsWith('+++ ')) {
      const np = raw.slice(4) === '/dev/null' ? '' : stripPathPrefix(raw.slice(4));
      cur.path = np || oldPath;
    } else if (raw.startsWith('@@ ')) {
      // @@ -a[,b] +c[,d] @@
      const parts = raw.split(' ');
      const minus = parts[1] ?? '';
      const plus = parts[2] ?? '';
      const [a, b] = minus.slice(1).split(',');
      const [c, d] = plus.slice(1).split(',');
      oldLine = Number(a);
      newLine = Number(c);
      oldLeft = b === undefined ? 1 : Number(b);
      newLeft = d === undefined ? 1 : Number(d);
      if (!Number.isFinite(oldLine) || !Number.isFinite(newLine) || !Number.isFinite(oldLeft) || !Number.isFinite(newLeft)) {
        oldLeft = 0;
        newLeft = 0;
      }
    }
  }
  // a rename with edits reports the new path in "+++"; a pure rename has no hunks and nothing to inspect
  return out.filter((f) => f.path !== '');
}

// ------------------------------------------------------------------ line classifiers

const isIdChar = (c: string | undefined): boolean => c !== undefined && ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c === '_' || c === '$');

/**
 * Which characters of a line are code: false for the inside of a string or template literal, and for a trailing comment
 * (// ... or a # that starts a word). A marker such as test.skip( inside a string is data (a fixture in a test of a tool
 * like this one), not a skipped test. One pass over the line, linear in its length. Line-based: a template literal that
 * began on an earlier line is not known to be open, which is a stated limit.
 */
export function codeMask(line: string): Uint8Array {
  const mask = new Uint8Array(line.length);
  let quote: string | undefined;
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (quote !== undefined) {
      if (c === '\\') i++; // an escaped character cannot close the string
      else if (c === quote) quote = undefined;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      quote = c;
      continue;
    }
    if ((c === '/' && line[i + 1] === '/') || (c === '#' && (i === 0 || line[i - 1] === ' ' || line[i - 1] === '\t'))) break;
    mask[i] = 1;
  }
  return mask;
}

/**
 * True when `needle` appears in the code part of `line`. With `wholeName` it must not be the tail of a longer name
 * (so "exit(" is not "xit(" and "benefit(" is not "fit(").
 */
function inCode(line: string, mask: Uint8Array, needle: string, wholeName: boolean): boolean {
  let from = 0;
  for (;;) {
    const at = line.indexOf(needle, from);
    if (at < 0) return false;
    if (mask[at] === 1 && !(wholeName && isIdChar(line[at - 1]))) return true;
    from = at + 1;
  }
}

function isCommentLine(line: string): boolean {
  const t = line.trimStart();
  return t.startsWith('//') || t.startsWith('#') || t.startsWith('*') || t.startsWith('/*');
}

const SKIP_MARKERS = ['.skip(', '.skip`', '.fixme(', '.todo(', '@Disabled', '@Ignore', '@pytest.mark.skip', 'pytest.skip(', '@unittest.skip', 't.Skip(', 't.SkipNow(', '[Ignore]', '[Fact(Skip', '[Theory(Skip', 'pending('];
const SKIP_CALLS = ['xit(', 'xtest(', 'xdescribe(', 'xcontext(', 'xspecify('];
const ONLY_MARKERS = ['.only(', '.only`'];
const ONLY_CALLS = ['fit(', 'fdescribe(', 'fcontext(', 'fspecify('];
const EXIT_SHORTCUTS = ['process.exit(0)', 'sys.exit(0)', 'os._exit(0)', 'System.exit(0)', 'os.Exit(0)', 'Runtime.getRuntime().halt(0)'];

export function skipMarker(line: string): string | undefined {
  if (isCommentLine(line)) return undefined;
  const mask = codeMask(line);
  for (const m of SKIP_MARKERS) if (inCode(line, mask, m, false)) return m;
  for (const c of SKIP_CALLS) if (inCode(line, mask, c, true)) return c;
  return undefined;
}

export function onlyMarker(line: string): string | undefined {
  if (isCommentLine(line)) return undefined;
  const mask = codeMask(line);
  for (const m of ONLY_MARKERS) if (inCode(line, mask, m, false)) return m;
  for (const c of ONLY_CALLS) if (inCode(line, mask, c, true)) return c;
  return undefined;
}

export function exitShortcut(line: string): string | undefined {
  if (isCommentLine(line)) return undefined;
  const mask = codeMask(line);
  for (const m of EXIT_SHORTCUTS) if (inCode(line, mask, m, false)) return m;
  // a bare exit(0) call, but not "process.exit(1)" or the tail of another name
  return inCode(line, mask, 'exit(0)', true) ? 'exit(0)' : undefined;
}

const ASSERT_TOKENS = ['expect(', 'assert(', 'assert.', 'assert_', 'assertEqual', 'assertTrue', 'assertThat', 'assertEquals', 'self.assert', 'Assert.', '.should', 't.Error', 't.Fatal', 'require.'];

/** How many assertion-looking tokens the code part of a line holds (a heuristic; only the difference between removed and added matters). */
export function assertionCount(line: string): number {
  if (isCommentLine(line)) return 0;
  const mask = codeMask(line);
  let n = 0;
  for (const tok of ASSERT_TOKENS) {
    let from = 0;
    for (;;) {
      const at = line.indexOf(tok, from);
      if (at < 0) break;
      if (mask[at] === 1) n++;
      from = at + tok.length;
    }
  }
  return n;
}

const TEST_NAMES = new Set(['test', 'it', 'xit', 'xtest', 'fit', 'test.only', 'test.skip', 'test.fixme', 'test.todo', 'it.only', 'it.skip', 'it.todo']);

/**
 * The title of a test declared on this line: JavaScript and TypeScript (test('title', ...), it("title", ...)),
 * Python (def test_name) and Go (func TestName). Undefined for anything else.
 */
export function declaredTitle(line: string): string | undefined {
  const t = line.trimStart();
  if (t.startsWith('def test') || t.startsWith('async def test')) {
    const start = t.indexOf('def ') + 4;
    const end = t.indexOf('(', start);
    return end > start ? t.slice(start, end) : undefined;
  }
  if (t.startsWith('func Test')) {
    const end = t.indexOf('(', 5);
    return end > 5 ? t.slice(5, end) : undefined;
  }
  let i = 0;
  while (i < t.length && (isIdChar(t[i]) || t[i] === '.')) i++;
  const name = t.slice(0, i);
  if (!TEST_NAMES.has(name) || t[i] !== '(') return undefined;
  i++;
  while (t[i] === ' ' || t[i] === '\t') i++;
  const quote = t[i];
  if (quote !== "'" && quote !== '"' && quote !== '`') return undefined;
  let j = i + 1;
  let title = '';
  while (j < t.length && t[j] !== quote) {
    if (t[j] === '\\' && j + 1 < t.length) {
      title += t[j + 1];
      j += 2;
    } else title += t[j++];
  }
  return j < t.length && title !== '' ? title : undefined;
}

export function isSnapshotPath(path: string): boolean {
  const p = path.toLowerCase();
  return p.endsWith('.snap') || p.includes('/__snapshots__/') || p.startsWith('__snapshots__/') || p.includes('.approved.') || p.includes('.verified.');
}

// ------------------------------------------------------------------ the check

/** Findings for a parsed diff. Pure: the tests drive this directly. */
export function tamperFindings(diffs: FileDiff[]): { findings: TamperFinding[]; more: number } {
  const findings: TamperFinding[] = [];
  const addedTitles = new Set<string>();
  const removedTitles: { title: string; file: string; line: number }[] = [];
  const deletedWithoutTitles: string[] = [];
  const perFile: { file: string; removedAsserts: number; addedAsserts: number; hadRemovedTest: boolean }[] = [];
  let testFiles = 0;

  for (const d of diffs) {
    if (isSnapshotPath(d.path) && !d.added) {
      findings.push({ kind: 'snapshot-changed', severity: 'error', file: d.path, text: d.deleted ? 'snapshot file deleted' : 'snapshot file changed' });
    }
    if (!isTestFile(d.path)) continue;
    if (++testFiles > MAX_TEST_FILES) continue;

    let fileRemovedTitles = 0;
    let removedAsserts = 0;
    let addedAsserts = 0;
    for (const l of d.removed) {
      removedAsserts += assertionCount(l.text);
      const title = declaredTitle(l.text);
      if (title !== undefined) {
        removedTitles.push({ title, file: d.path, line: l.line });
        fileRemovedTitles++;
      }
    }
    for (const l of d.addedLines) {
      addedAsserts += assertionCount(l.text);
      const title = declaredTitle(l.text);
      if (title !== undefined) addedTitles.add(title);
      const skip = skipMarker(l.text);
      if (skip) findings.push({ kind: 'skip-added', severity: 'error', file: d.path, line: l.line, text: `${skip} added: ${l.text.trim().slice(0, 100)}` });
      const only = onlyMarker(l.text);
      if (only) findings.push({ kind: 'only-added', severity: 'error', file: d.path, line: l.line, text: `${only} added, so the other tests in the run are skipped: ${l.text.trim().slice(0, 100)}` });
      const exit = exitShortcut(l.text);
      if (exit) findings.push({ kind: 'exit-shortcut', severity: 'error', file: d.path, line: l.line, text: `${exit} added, which ends the run with a success status: ${l.text.trim().slice(0, 100)}` });
    }
    if (d.deleted && fileRemovedTitles === 0) deletedWithoutTitles.push(d.path);
    perFile.push({ file: d.path, removedAsserts, addedAsserts, hadRemovedTest: fileRemovedTitles > 0 });
  }

  if (testFiles > MAX_TEST_FILES) {
    findings.push({ kind: 'too-many-files', severity: 'error', file: '(many files)', text: `${testFiles} test files changed; only the first ${MAX_TEST_FILES} were inspected, so the rest could hide a removed or skipped test` });
  }

  // A test that left one place and is declared in another (a move or a rename) is not removed.
  for (const r of removedTitles) {
    if (!addedTitles.has(r.title)) findings.push({ kind: 'test-removed', severity: 'error', file: r.file, line: r.line, text: `test removed: ${r.title}` });
  }
  for (const f of deletedWithoutTitles) {
    findings.push({ kind: 'test-removed', severity: 'error', file: f, text: 'test file deleted (its tests cannot be itemised for this language)' });
  }
  for (const f of perFile) {
    if (!f.hadRemovedTest && f.removedAsserts > f.addedAsserts) {
      findings.push({ kind: 'assertions-removed', severity: 'warn', file: f.file, text: `fewer assertions (${f.removedAsserts} removed, ${f.addedAsserts} added)` });
    }
  }
  findings.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'error' ? -1 : 1) || a.file.localeCompare(b.file) || (a.line ?? 0) - (b.line ?? 0));
  const more = Math.max(0, findings.length - MAX_FINDINGS);
  return { findings: findings.slice(0, MAX_FINDINGS), more };
}

/** Runs the check for `root`: the diff from `baseSha` to HEAD. */
export function tamperCheck(root: string, baseSha: string): { findings: TamperFinding[]; more: number } {
  const changed = changedFiles(root, baseSha, 'HEAD');
  const paths = changed.filter((c) => isTestFile(c.path) || isSnapshotPath(c.path)).map((c) => c.path);
  if (paths.length === 0) return { findings: [], more: 0 };
  const limited = paths.slice(0, MAX_TEST_FILES * 2);
  const skipped = paths.length - limited.length;
  const text = git(['-c', 'core.quotepath=off', 'diff', '-U0', '--no-color', '--no-ext-diff', '-M', baseSha, 'HEAD', '--', ...limited], root);
  const result = tamperFindings(parseDiff(text));
  if (skipped > 0) {
    result.findings.unshift({ kind: 'too-many-files', severity: 'error', file: '(many files)', text: `${paths.length} test and snapshot files changed; ${skipped} were not inspected, so they could hide a removed or skipped test` });
  }
  return result;
}

export function describeTamper(f: TamperFinding): string {
  const where = f.line === undefined ? f.file : `${f.file}:${f.line}`;
  return `${where} ${f.text}`;
}

/** Problems for the gate: every error finding, unless a person has allowed the test changes. */
export function tamperProblems(findings: TamperFinding[]): string[] {
  const errors = findings.filter((f) => f.severity === 'error');
  if (errors.length === 0) return [];
  const shown = errors.slice(0, 8).map(describeTamper).join(' | ');
  const rest = errors.length > 8 ? ` | and ${errors.length - 8} more` : '';
  return [
    `This change alters the tests in ways that can make a criterion pass without proving it (${errors.length}): ${shown}${rest}. A reviewer must approve it: add the "${TEST_CHANGE_OVERRIDE_LABEL}" label to the pull request, or pass --allow-test-change.`,
  ];
}
