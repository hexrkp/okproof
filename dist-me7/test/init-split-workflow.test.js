// The split-trust workflows written by `okproof init --workflow --split` (docs/fork-pull-requests.md).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanEnv } from './helpers/clean-env.js';
import { RUNNERS, SPLIT_GATE_FILE, SPLIT_TESTS_FILE, SPLIT_TESTS_NAME, runInit, workflowFor, workflowsFor } from '../src/init.js';
import { okproofActionRef } from '../src/release-info.js';
const SHA = 'a'.repeat(40);
const ref = okproofActionRef({ commit: SHA, version: '0.9.0' });
const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
const tmp = () => mkdtemp(join(tmpdir(), 'okproof-split-'));
/** Lines inside `run:` blocks (inline value or indented block scalar). */
function runLines(yml) {
    const lines = yml.split('\n');
    const out = [];
    for (let i = 0; i < lines.length; i++) {
        const m = /^(\s*)(?:- )?run:\s*(.*)$/.exec(lines[i]);
        if (!m)
            continue;
        const indent = m[1].length;
        const rest = m[2];
        if (rest !== '' && rest !== '|' && rest !== '>') {
            out.push(rest);
            continue;
        }
        for (let j = i + 1; j < lines.length; j++) {
            const l = lines[j];
            if (l.trim() !== '' && l.length - l.trimStart().length <= indent)
                break;
            out.push(l);
        }
    }
    return out;
}
for (const runner of RUNNERS) {
    test(`split tests workflow (${runner}): read-only, no secrets, uploads the artifact`, () => {
        const { tests } = workflowsFor({ runner, ref });
        assert.match(tests, /^name: okproof tests$/m);
        assert.match(tests, /^on:\n {2}pull_request:/m);
        assert.equal(tests.match(/contents: read/g).length, 2);
        assert.doesNotMatch(tests, /: write/);
        assert.doesNotMatch(tests, /secrets\./);
        assert.doesNotMatch(tests, /pull_request_target|workflow_run/);
        assert.match(tests, /name: okproof-results/);
        assert.match(tests, /okproof-pr\.json/);
        assert.match(tests, /persist-credentials: false/);
        assert.doesNotMatch(tests, /\t/);
        for (const l of runLines(tests))
            assert.doesNotMatch(l, /\$\{\{/, `run line has an expression: ${l}`);
        // Same install and test steps as the single workflow.
        const single = workflowFor(runner, ref);
        for (const l of single.split('\n').filter((x) => /^ {6}- run: |^ {8}run: /.test(x)))
            assert.ok(tests.includes(l), `missing: ${l}`);
        // Every third-party action is pinned to a full commit SHA.
        for (const m of tests.matchAll(/uses: (\S+)/g))
            assert.match(m[1], /@[0-9a-f]{40}$/);
    });
    test(`split gate workflow (${runner}): workflow_run, published runtime, no PR code run`, () => {
        const { tests, gate } = workflowsFor({ runner, ref });
        const nameOfTests = /^name: (.*)$/m.exec(tests)[1];
        assert.equal(nameOfTests, SPLIT_TESTS_NAME);
        assert.match(gate, new RegExp(`workflow_run:\\n {4}workflows: \\["${nameOfTests}"\\]\\n {4}types: \\[completed\\]`));
        assert.match(gate, /workflow_run\.event == 'pull_request'/);
        assert.doesNotMatch(gate, /pull_request_target/);
        assert.doesNotMatch(gate, /^on:\n {2}pull_request:/m);
        assert.match(gate, /runtime: published/);
        assert.doesNotMatch(gate, /runtime: source/);
        assert.doesNotMatch(gate, /secrets\./);
        assert.match(gate, /run-id: \$\{\{ github\.event\.workflow_run\.id \}\}/);
        assert.match(gate, /uses: okproof\/okproof@a{40} # v0\.9\.0/);
        assert.doesNotMatch(gate, /\t/);
        for (const l of runLines(gate))
            assert.doesNotMatch(l, /\$\{\{/, `run line has an expression: ${l}`);
        for (const m of gate.matchAll(/uses: (\S+)/g))
            assert.match(m[1], /@[0-9a-f]{40}$/);
        // The checkout is data only, and nothing after it runs npm, npx or a node script.
        const co = /actions\/checkout@[0-9a-f]{40}[^\n]*\n {8}with:\n((?: {10}.*\n)+)/.exec(gate);
        assert.ok(co, 'checkout step found');
        assert.match(co[1], /persist-credentials: false/);
        assert.match(co[1], /ref: \$\{\{ steps\.pr\.outputs\.head_sha \}\}/);
        const after = gate.slice(gate.indexOf('actions/checkout@'));
        for (const l of runLines(after))
            assert.doesNotMatch(l, /\b(npm|npx|node|pnpm|yarn)\b|\.\/[\w-]+\.(sh|mjs|js)/, `PR-reachable command after checkout: ${l}`);
        // Least privilege.
        assert.match(gate, /checks: write/);
        assert.doesNotMatch(gate, /id-token|attestations|contents: write|pull-requests: write/);
    });
}
test('split gate validates every field of okproof-pr.json and binds it to the triggering run', () => {
    const { gate } = workflowsFor({ runner: 'vitest', ref });
    for (const needle of ['Number.isSafeInteger(data.pr)', 'isHex40(data.head_sha)', 'isHex40(data.merge_sha)', 'okBranch(data.base_ref)', 'TRUSTED_HEAD_SHA'])
        assert.ok(gate.includes(needle), needle);
    assert.match(gate, /GITHUB_OUTPUT/);
    assert.match(gate, /randomUUID/);
});
test('the default workflow is unchanged by the split option existing', () => {
    const single = workflowFor('vitest', ref);
    assert.match(single, /^name: okproof\n/);
    assert.match(single, /pull-requests: write/);
});
test('the unpinned fallback keeps its comment lines in the gate', () => {
    const { gate } = workflowsFor({ runner: 'vitest', ref: okproofActionRef({ commit: undefined, version: '0.9.0' }) });
    assert.match(gate, / {6}# Tags can be moved/);
});
test('init --workflow --split writes both files; a second run is a no-op', async () => {
    const cwd = await tmp();
    const first = await runInit({ cwd, workflow: true, split: true, runner: 'vitest' });
    assert.ok(first.created.includes(SPLIT_TESTS_FILE));
    assert.ok(first.created.includes(SPLIT_GATE_FILE));
    assert.ok(!first.created.includes('.github/workflows/okproof.yml'));
    const pair = workflowsFor({ runner: 'vitest' });
    assert.equal(await readFile(join(cwd, SPLIT_TESTS_FILE), 'utf8'), pair.tests);
    assert.equal(await readFile(join(cwd, SPLIT_GATE_FILE), 'utf8'), pair.gate);
    const second = await runInit({ cwd, workflow: true, split: true, runner: 'vitest' });
    assert.deepEqual(second.created, []);
    assert.ok(second.skipped.some((s) => s.startsWith(SPLIT_TESTS_FILE)));
    assert.ok(second.skipped.some((s) => s.startsWith(SPLIT_GATE_FILE)));
});
test('runInit rejects split without workflow, and the CLI exits 2', async () => {
    const cwd = await tmp();
    await assert.rejects(runInit({ cwd, split: true }), /--split needs --workflow/);
    const r = spawnSync(process.execPath, [cli, 'init', '--split'], { cwd, encoding: 'utf8', env: cleanEnv() });
    assert.equal(r.status, 2);
    assert.match(r.stderr, /--split needs --workflow/);
    const ok = spawnSync(process.execPath, [cli, 'init', '--workflow', '--split'], { cwd, encoding: 'utf8', env: cleanEnv() });
    assert.equal(ok.status, 0, ok.stderr);
    assert.match(await readFile(join(cwd, SPLIT_GATE_FILE), 'utf8'), /^# okproof, part 2 of 2/);
});
test('the split gate hands its checked pull request head to okproof as the recorded commit', async () => {
    const { workflowsFor } = await import('../src/init.js');
    const { gate } = workflowsFor({ runner: 'playwright', ref: { uses: 'okproof/okproof@' + 'a'.repeat(40), version: '0.9.0', comments: [] } });
    assert.match(gate, /OKPROOF_RECORDED_COMMIT: \$\{\{ steps\.pr\.outputs\.head_sha \}\}/);
    // and it is set on the okproof step, before its inputs
    const step = gate.slice(gate.indexOf('- id: okproof'));
    assert.ok(step.indexOf('OKPROOF_RECORDED_COMMIT') < step.indexOf('expect-commit:'));
});
