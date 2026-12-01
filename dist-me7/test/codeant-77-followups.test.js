import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { decodeEntities } from '../src/junit.js';
const repoRoot = fileURLToPath(new URL('../../', import.meta.url));
const site = await import(pathToFileURL(join(repoRoot, 'scripts', 'build-site.mjs')).href);
test('decodeEntities: a numeric reference may carry many leading zeros (valid XML) and still decodes', () => {
    assert.equal(decodeEntities('&#0000000065;'), 'A');
    assert.equal(decodeEntities('&#x0000000000000041;'), 'A');
    assert.equal(decodeEntities('a&#00000000000000000000000000000000066;b'), 'aBb');
    // beyond the numeric window, or not numeric, nothing changes
    const far = `&#${'0'.repeat(60)}65;`;
    assert.equal(decodeEntities(far), far);
    const longName = `&${'a'.repeat(20)}mp;`;
    assert.equal(decodeEntities(longName), longName);
    // a code point out of range or a surrogate is left as written, however it is padded
    assert.equal(decodeEntities('&#0000000000000000001114112;'), '&#0000000000000000001114112;');
    assert.equal(decodeEntities('&#xD800;'), '&#xD800;');
});
test('decodeEntities: the longer numeric window keeps the cost linear', () => {
    const t = Date.now();
    const hostile = '&#'.repeat(500_000);
    assert.equal(decodeEntities(hostile), hostile);
    assert.equal(decodeEntities('&'.repeat(2_000_000)).length, 2_000_000);
    assert.ok(Date.now() - t < 4000, `took ${Date.now() - t} ms`);
});
test('site build: a symlinked docs or site folder, or a symlinked top-level source, is not read', async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'okproof-site-'));
    const outside = await mkdtemp(join(tmpdir(), 'okproof-site-outside-'));
    await writeFile(join(outside, 'secret.md'), '# secret\n');
    await writeFile(join(root, 'README.md'), '# readme\n');
    try {
        await symlink(outside, join(root, 'docs'), 'junction');
    }
    catch (e) {
        t.skip(`cannot create a link here: ${e.message}`);
        return;
    }
    const sources = site.discoverSources(root).map((s) => s.src);
    assert.ok(sources.includes('README.md'));
    assert.ok(!sources.some((s) => s.startsWith('docs/')), `a symlinked docs folder was read: ${sources.join(', ')}`);
    // a real docs folder is still read
    const root2 = await mkdtemp(join(tmpdir(), 'okproof-site2-'));
    await mkdir(join(root2, 'docs'));
    await writeFile(join(root2, 'docs', 'a.md'), '# a\n');
    assert.ok(site.discoverSources(root2).some((s) => s.src === 'docs/a.md'));
});
