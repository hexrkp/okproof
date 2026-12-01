import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { noSymlinkPath } from '../src/worktree.js';
test('noSymlinkPath: a plain path, a missing path and a missing leaf are fine', async () => {
    const tree = await mkdtemp(join(tmpdir(), 'okproof-nsp-'));
    await mkdir(join(tree, 'src'));
    await writeFile(join(tree, 'src', 'a.ts'), 'x');
    assert.equal(await noSymlinkPath(tree, 'src/a.ts'), true);
    assert.equal(await noSymlinkPath(tree, 'src\a.ts'), true, 'backslash separators are handled');
    assert.equal(await noSymlinkPath(tree, 'src/new/deeper.ts'), true, 'nothing below a missing folder can be a link');
    assert.equal(await noSymlinkPath(tree, ''), true);
});
test('noSymlinkPath: a symlinked file or a symlinked folder is refused', async (t) => {
    const tree = await mkdtemp(join(tmpdir(), 'okproof-nsp2-'));
    const outside = await mkdtemp(join(tmpdir(), 'okproof-outside-'));
    await writeFile(join(outside, 'secret.ts'), 'x');
    try {
        await symlink(join(outside, 'secret.ts'), join(tree, 'link.ts'), 'file');
        await symlink(outside, join(tree, 'linked-dir'), 'junction');
    }
    catch (e) {
        t.skip(`cannot create symlinks here: ${e.message}`);
        return;
    }
    assert.equal(await noSymlinkPath(tree, 'link.ts'), false);
    assert.equal(await noSymlinkPath(tree, 'linked-dir/secret.ts'), false, 'a link anywhere on the way counts');
});
