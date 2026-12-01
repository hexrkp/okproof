import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanEnv } from './helpers/clean-env.js';
const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
const onOldNode = typeof globalThis.WebSocket === 'function' ? 'runs only on Node < 22 (no global WebSocket)' : false;
const run = (cwd, ...args) => spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8', env: cleanEnv() });
test('Node < 22: verify says it needs Node 22 and exits non-zero; check, ingest, gate and lint still work', { skip: onOldNode }, async () => {
    const root = await mkdtemp(join(tmpdir(), 'okproof-n20-'));
    try {
        await mkdir(join(root, '.okproof'));
        await writeFile(join(root, '.okproof', '1.md'), '## #1 Demo\n- [ ] Does the thing\n');
        await writeFile(join(root, 'junit.xml'), '<testsuite><testcase name="does it [okproof:1.1]" assertions="1"/></testsuite>');
        await writeFile(join(root, 'a.test.ts'), "test('x [okproof:1.1]', () => { expect(add(1)).toBe(2); });");
        const verify = run(root, 'verify', '--url', 'http://127.0.0.1:1', '--dir', '.okproof');
        assert.notEqual(verify.status, 0, verify.stdout + verify.stderr);
        assert.match(verify.stderr, /needs Node 22 or later/);
        assert.equal(run(root, 'check', '.okproof').status, 0);
        const ingest = run(root, 'ingest', 'junit.xml', '.okproof');
        assert.equal(ingest.status, 0, ingest.stderr + ingest.stdout);
        assert.match(ingest.stdout, /1\/1 criteria met, proven/);
        const gate = run(root, 'gate', '.okproof');
        assert.equal(gate.status, 0, gate.stderr + gate.stdout);
        const lint = run(root, 'lint', '--tests', 'a.test.ts', '.');
        assert.equal(lint.status, 0, lint.stderr + lint.stdout);
    }
    finally {
        await rm(root, { recursive: true, force: true });
    }
});
