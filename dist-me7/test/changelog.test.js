import { cleanEnv } from './helpers/clean-env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const script = fileURLToPath(new URL('../../scripts/changelog.mjs', import.meta.url));
const run = (root, ...a) => spawnSync(process.execPath, [script, ...a, '--root', root], { encoding: 'utf8', env: cleanEnv({}) });
async function repo(fragments, changelog) {
    const root = await mkdtemp(join(tmpdir(), 'okproof-changelog-'));
    await mkdir(join(root, 'changelog.d'));
    await writeFile(join(root, 'CHANGELOG.md'), changelog ?? '# Changelog\n\n## [Unreleased]\n\n### Added\n\n- old entry\n\n## [0.4.0] - 2026-01-01\n\n### Fixed\n\n- ancient\n');
    for (const [n, t] of Object.entries(fragments))
        await writeFile(join(root, 'changelog.d', n), t);
    return root;
}
test('--check passes for well-formed fragments and names each bad one', async () => {
    const ok = await repo({ 'a.fixed.md': '- one\n- two\n', 'b.added.md': 'plain text entry' });
    assert.equal(run(ok, '--check').status, 0);
    const bad = await repo({ 'a.md': 'x', 'b.nonsense.md': 'x', 'c.fixed.md': '   \n', 'd.txt': 'x' });
    const r = run(bad, '--check');
    assert.equal(r.status, 1);
    for (const n of ['a.md', 'b.nonsense.md', 'c.fixed.md', 'd.txt'])
        assert.ok(r.stderr.includes(n), `${n} is reported`);
});
test('--release merges fragments under Unreleased, in existing and new sections, and deletes them', async () => {
    const root = await repo({ 'm.added.md': '- new thing', 'n.fixed.md': 'a bug is gone', 'o.added.md': '- another thing' });
    const r = run(root, '--release');
    assert.equal(r.status, 0, r.stderr);
    const text = await readFile(join(root, 'CHANGELOG.md'), 'utf8');
    const added = text.indexOf('### Added');
    assert.ok(text.indexOf('- old entry') > added && text.indexOf('- new thing') > text.indexOf('- old entry'));
    assert.ok(text.indexOf('- another thing') > text.indexOf('- new thing'), 'fragments are applied in file-name order');
    const fixedUnreleased = text.indexOf('### Fixed');
    assert.ok(fixedUnreleased > 0 && fixedUnreleased < text.indexOf('## [0.4.0]'), 'a new category is created inside Unreleased');
    assert.ok(text.includes('- a bug is gone'));
    assert.ok(text.indexOf('- ancient') > text.indexOf('## [0.4.0]'), 'released sections are untouched');
    assert.deepEqual(await readdir(join(root, 'changelog.d')), []);
});
test('--release with no fragments changes nothing, and refuses when one is malformed', async () => {
    const none = await repo({});
    const before = await readFile(join(none, 'CHANGELOG.md'), 'utf8');
    assert.equal(run(none, '--release').status, 0);
    assert.equal(await readFile(join(none, 'CHANGELOG.md'), 'utf8'), before);
    const bad = await repo({ 'x.bogus.md': 'x' });
    assert.equal(run(bad, '--release').status, 1);
    assert.deepEqual(await readdir(join(bad, 'changelog.d')), ['x.bogus.md'], 'nothing is deleted when the release is refused');
});
test('--release works when Unreleased has no sections yet', async () => {
    const root = await repo({ 'q.changed.md': '- tweak' }, '# Changelog\n\n## [Unreleased]\n\n## [0.4.0] - 2026-01-01\n\n- old\n');
    assert.equal(run(root, '--release').status, 0);
    const text = await readFile(join(root, 'CHANGELOG.md'), 'utf8');
    assert.ok(text.indexOf('### Changed') > text.indexOf('## [Unreleased]') && text.indexOf('### Changed') < text.indexOf('## [0.4.0]'));
});
test('--require-added fails a change that adds no fragment, and passes one that adds a fragment (even category none)', async () => {
    const root = await mkdtemp(join(tmpdir(), 'okproof-changelog-req-'));
    const git = (...a) => spawnSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { encoding: 'utf8' });
    git('init', '-q');
    await mkdir(join(root, 'changelog.d'));
    await writeFile(join(root, 'changelog.d', 'old.fixed.md'), '- already released work\n');
    await writeFile(join(root, 'CHANGELOG.md'), '# Changelog\n\n## [Unreleased]\n');
    git('add', '-A');
    git('commit', '-q', '-m', 'base');
    const base = git('rev-parse', 'HEAD').stdout.trim();
    // a change with no new fragment: the old one still sits in the folder, which must not count
    await writeFile(join(root, 'code.txt'), 'x');
    git('add', '-A');
    git('commit', '-q', '-m', 'change without fragment');
    const none = run(root, '--check', '--require-added', base);
    assert.equal(none.status, 1, none.stdout + none.stderr);
    assert.match(none.stderr, /adds no changelog fragment/);
    await writeFile(join(root, 'changelog.d', 'tidy.none.md'), 'internal tidy-up, nothing user-visible');
    git('add', '-A');
    git('commit', '-q', '-m', 'add fragment');
    assert.equal(run(root, '--check', '--require-added', base).status, 0);
    assert.equal(run(root, '--check', '--require-added', '--oops').status, 2, 'a flag-looking base is refused');
    // the "none" fragment is not copied into the changelog at release
    assert.equal(run(root, '--release').status, 0);
    const text = await readFile(join(root, 'CHANGELOG.md'), 'utf8');
    assert.ok(text.includes('already released work') && !text.includes('internal tidy-up'));
});
