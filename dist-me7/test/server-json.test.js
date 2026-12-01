import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const script = join(process.cwd(), 'scripts', 'check-server-json.mjs');
const check = (root) => spawnSync(process.execPath, [script, root], { encoding: 'utf8' });
test('server.json in the repository matches package.json', () => {
    const r = check(process.cwd());
    assert.equal(r.status, 0, r.stderr);
});
test('check-server-json rejects a mismatched name or version', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'okproof-sj-'));
    try {
        const pkg = JSON.parse(await readFile('package.json', 'utf8'));
        const server = JSON.parse(await readFile('server.json', 'utf8'));
        assert.equal(server.name, pkg.mcpName);
        server.version = '9.9.9';
        server.name = 'io.github.someone/else';
        delete server.description;
        await writeFile(join(dir, 'package.json'), JSON.stringify(pkg));
        await writeFile(join(dir, 'server.json'), JSON.stringify(server));
        const r = check(dir);
        assert.equal(r.status, 1);
        assert.match(r.stderr, /mcpName/);
        assert.match(r.stderr, /version/);
        assert.match(r.stderr, /description/);
    }
    finally {
        await rm(dir, { recursive: true, force: true });
    }
});
