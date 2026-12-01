// `okproof review`: one table a reviewer can read without running anything.
//
// For each criterion: its text (and the base text when the pull request changed it), the
// result, the evidence level against the level required, the tests that claim it (file and
// line when lint can find them) and whether each claiming test file changed in this pull
// request, and the flags a reviewer should look at. It reads files only; it never runs tests.
import { diffCriteria, describeChange, proofDirRelative, resolveCriteriaBase } from './criteria-diff.js';
import { formatLevel } from './evidence.js';
import { loadResults, splitResultsSpec } from './results-merge.js';
import { ledgersFromResults } from './trust.js';
import { repoRoot } from './worktree.js';
import { spawnSync } from 'node:child_process';
function changedPaths(root, baseSha) {
    const r = spawnSync('git', ['diff', '--no-ext-diff', '--no-textconv', '--name-only', '-z', baseSha, 'HEAD', '--'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    return new Set(r.status === 0 ? r.stdout.split('\0').filter(Boolean) : []);
}
const norm = (p) => p.replace(/\\/g, '/').replace(/^\.\//, '');
export async function buildReview(opts) {
    const cwd = opts.cwd ?? process.cwd();
    const root = repoRoot(cwd);
    const baseSha = opts.base === undefined ? undefined : resolveCriteriaBase(root, opts.base);
    const changedFiles = baseSha ? changedPaths(root, baseSha) : undefined;
    const rows = [];
    const removed = [];
    const warnings = [];
    // Read the results once: every proof folder shares the run, and the notes about the files belong to the review.
    const loaded = await loadResults(splitResultsSpec(opts.results), { format: opts.format });
    warnings.push(...loaded.warnings);
    for (const dir of opts.dirs) {
        let lint;
        const ledgers = await ledgersFromResults(dir, opts.results, { format: opts.format, lint: opts.lint ?? {}, onLint: (l) => void (lint = l), loaded, minLevel: opts.minLevel, proofMatchesBase: opts.proofMatchesBase, tagScope: opts.tagScope, allowQuarantined: opts.allowQuarantined, strictAssertions: opts.strictAssertions });
        const changes = baseSha ? await diffCriteria(root, proofDirRelative(root, dir), baseSha, opts.minLevel ?? 2) : [];
        const where = new Map();
        for (const f of [...(lint?.weak ?? []), ...(lint?.asserting ?? [])]) {
            for (const id of f.ids)
                where.set(id, [...(where.get(id) ?? []), { file: norm(f.file), line: f.line }]);
        }
        for (const ledger of ledgers) {
            for (const e of ledger.entries)
                rows.push(rowFor(ledger.issue, e, changes, where.get(e.id) ?? [], changedFiles));
        }
        removed.push(...changes.filter((c) => c.kind === 'removed' || c.kind === 'file-removed'));
    }
    return { schemaVersion: 1, ...(baseSha ? { base: baseSha } : {}), rows, warnings, removed };
}
function rowFor(issue, e, changes, locs, changedFiles) {
    const own = changes.filter((c) => c.issue === issue && c.id === e.id && c.kind !== 'added');
    const added = changes.some((c) => c.issue === issue && c.id === e.id && c.kind === 'added');
    const flags = [];
    if (e.weak && e.weak.length > 0)
        flags.push(`weak test: ${e.weak.join('; ')}`);
    if (e.reason)
        flags.push(e.reason);
    if (e.quarantined && e.quarantined.length > 0)
        flags.push(`quarantined: ${e.quarantined.map((q) => q.title).join('; ')}`);
    const tests = e.tests.map((t, i) => {
        const loc = locs[i] ?? locs[0];
        const file = t.file ? norm(t.file) : loc?.file;
        return {
            title: t.title,
            status: t.status,
            ...(t.assertions !== undefined ? { assertions: t.assertions } : {}),
            ...(file ? { file } : {}),
            ...(loc ? { line: loc.line } : {}),
            ...(changedFiles && file ? { changed: changedFiles.has(file) } : {}),
        };
    });
    const weakened = own.filter((c) => c.weakens);
    return {
        issue,
        id: e.id,
        text: e.text,
        ...(weakened.length > 0 ? { change: weakened.map(describeChange).join(' | '), ...(own.find((c) => c.kind === 'edited')?.was ? { was: own.find((c) => c.kind === 'edited').was } : {}) } : added ? { change: 'new criterion' } : {}),
        verdict: e.verdict,
        ...(e.level !== undefined ? { level: e.level } : {}),
        ...(e.required !== undefined ? { required: e.required } : {}),
        tests,
        flags,
    };
}
/** One markdown table cell: backslashes first (so the escape added for a pipe is not undone by a backslash already there), then pipes, then `<` (text from a pull request must not become HTML in the summary), then line breaks. */
export const cell = (s) => s.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/</g, '&lt;').replace(/\r?\n/g, ' ');
export function renderReviewMarkdown(r) {
    const lines = ['### okproof · reviewer table', ''];
    if (r.rows.length === 0 && r.removed.length === 0)
        return lines.concat('No criteria to review.').join('\n');
    for (const w of r.warnings)
        lines.push(`> ${w.replace(/^okproof: /, '')}`, '');
    if (!r.base)
        lines.push('_No base given: the criteria-change and "test changed" columns are blank. Pass `--base <ref>`._', '');
    lines.push('| Criterion | Change | Result | Level | Claiming tests | Flags |', '| --- | --- | --- | --- | --- | --- |');
    for (const row of r.rows) {
        const text = row.was ? `${cell(row.text)}<br>_was:_ ${cell(row.was)}` : cell(row.text);
        const tests = row.tests.length === 0 ? 'none' : row.tests.map((t) => `${cell(t.title)} (${t.status}${t.file ? `, ${t.file}${t.line ? `:${t.line}` : ''}` : ''}${t.changed === undefined ? '' : t.changed ? ', changed in this PR' : ', unchanged'})`).join('<br>');
        const level = row.level !== undefined && row.required !== undefined ? formatLevel(row.level, row.required) : row.level !== undefined ? `E${row.level}` : '';
        lines.push(`| \`${row.id}\` ${text} | ${row.change ? cell(row.change) : ''} | ${row.verdict} | ${level} | ${tests} | ${cell(row.flags.join('; '))} |`);
    }
    if (r.removed.length > 0) {
        lines.push('', '**Removed from the proof in this pull request:**');
        for (const c of r.removed)
            lines.push(`- ${describeChange(c)}`);
    }
    return lines.join('\n');
}
