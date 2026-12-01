import { cleanEnv } from './helpers/clean-env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildLedger, parseProof, validateLedger, parseLedgerText, VERDICTS } from '../src/index.js';
import { readRuns } from '../src/report.js';
const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
function okproof(args) {
    const env = cleanEnv();
    delete env.GITHUB_ACTIONS;
    delete env.GITHUB_TOKEN;
    delete env.GH_TOKEN;
    const r = spawnSync(process.execPath, [cli, ...args], { env, encoding: 'utf8' });
    return { status: r.status, out: `${r.stdout}${r.stderr}` };
}
const PROOF = '## #7 Demo\n- [ ] First thing works\n- [ ] Second thing works\n';
const real = () => buildLedger(parseProof(PROOF), [
    { title: 'a [okproof:7.1]', status: 'passed', assertions: 2 },
    { title: 'b [okproof:7.2]', status: 'failed', assertions: 1 },
]);
const clone = (v) => JSON.parse(JSON.stringify(v));
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mutate = (f) => {
    const l = clone(real());
    f(l);
    return l;
};
test('the verdict list covers every verdict', () => {
    assert.deepEqual([...VERDICTS].sort(), ['failed', 'flaky', 'insufficient', 'met', 'partial', 'unproven', 'untested', 'wrong-build']);
});
const INVALID = [
    ['null', null, /JSON object/],
    ['array', [], /array/],
    ['string', 'ledger', /JSON object/],
    ['missing issue', mutate((l) => delete l.issue), /issue must be a string/],
    ['non-string title', mutate((l) => (l.title = 5)), /title must be a string/],
    ['entries not an array', mutate((l) => (l.entries = { a: 1 })), /entries must be an array/],
    ['null entry', mutate((l) => (l.entries[0] = null)), /entries\[0\] must be an object/],
    ['non-string id', mutate((l) => (l.entries[0].id = 7)), /id must be a string/],
    ['unknown verdict', mutate((l) => (l.entries[0].verdict = 'maybe')), /verdict must be one of/],
    ['level 9', mutate((l) => (l.entries[0].level = 9)), /level must be a whole number from 0 to 4/],
    ['negative level', mutate((l) => (l.entries[0].level = -1)), /level/],
    ['non-numeric required', mutate((l) => (l.entries[0].required = 'E2')), /required/],
    ['tests not an array', mutate((l) => (l.entries[0].tests = 'x')), /tests must be an array/],
    ['test without status', mutate((l) => delete l.entries[0].tests[0].status), /status must be a string/],
    ['proven not boolean', mutate((l) => (l.proven = 'yes')), /proven must be true or false/],
    ['proven true with a failed entry', mutate((l) => (l.proven = true)), /proven says true but entry 7\.2 is failed/],
    [
        'proven false with every entry met',
        mutate((l) => {
            l.entries[1].verdict = 'met';
            l.proven = false;
        }),
        /proven says false/,
    ],
    ['schemaVersion 2', mutate((l) => (l.schemaVersion = 2)), /schemaVersion 2 is newer than this okproof understands: upgrade okproof/],
    ['schemaVersion string', mutate((l) => (l.schemaVersion = '1')), /schemaVersion/],
    [
        'oversize entries',
        mutate((l) => {
            l.entries = Array.from({ length: 5001 }, (_, i) => ({ id: `7.${i}`, text: 't', verdict: 'met', tests: [] }));
        }),
        /limit is 5000/,
    ],
    ['oversize tests', mutate((l) => (l.entries[0].tests = Array.from({ length: 1001 }, () => ({ title: 't', status: 'passed' })))), /limit is 1000/],
    ['oversize string', mutate((l) => (l.title = 'x'.repeat(10_001))), /longer than 10000/],
];
for (const [name, value, message] of INVALID) {
    test(`validateLedger rejects: ${name}`, () => {
        let r;
        assert.doesNotThrow(() => (r = validateLedger(value)));
        assert.equal(r.ok, false);
        if (!r.ok) {
            assert.ok(r.problems.length > 0);
            assert.match(r.problems.join(' | '), message);
        }
    });
}
test('validateLedger never throws on hostile values', () => {
    const hostile = [
        undefined,
        0,
        NaN,
        true,
        () => 1,
        { entries: [[]], issue: 1 },
        {
            get entries() {
                throw new Error('boom');
            },
        },
    ];
    for (const v of hostile)
        assert.doesNotThrow(() => validateLedger(v));
});
test('a ledger from the real builder validates, round-trips through JSON, and has schemaVersion 1', () => {
    const ledger = real();
    assert.equal(ledger.schemaVersion, 1);
    assert.equal(validateLedger(ledger).ok, true);
    const text = JSON.stringify(ledger, null, 2);
    const again = parseLedgerText(text);
    assert.equal(again.ok, true);
    if (again.ok)
        assert.deepEqual(again.ledger, JSON.parse(text));
    // A ledger with no schemaVersion (older okproof) still validates.
    const old = clone(ledger);
    delete old.schemaVersion;
    assert.equal(validateLedger(old).ok, true);
    // A proven ledger validates too.
    const proven = buildLedger(parseProof(PROOF), [
        { title: 'a [okproof:7.1]', status: 'passed', assertions: 1 },
        { title: 'b [okproof:7.2]', status: 'passed', assertions: 1 },
    ]);
    assert.equal(proven.proven, true);
    assert.equal(validateLedger(JSON.parse(JSON.stringify(proven))).ok, true);
});
test('parseLedgerText tells bad JSON from a bad ledger', () => {
    const bad = parseLedgerText('{nope');
    assert.equal(bad.ok, false);
    if (!bad.ok)
        assert.equal(bad.invalidJson, true);
    const shape = parseLedgerText('[]');
    assert.equal(shape.ok, false);
    if (!shape.ok)
        assert.equal(shape.invalidJson, false);
});
async function folderWithLedger(ledger) {
    const root = await mkdtemp(join(tmpdir(), 'okproof-lb-'));
    const dir = join(root, '.okproof');
    await mkdir(dir);
    await writeFile(join(dir, '7.md'), PROOF);
    await writeFile(join(dir, 'ledger-7.json'), JSON.stringify(ledger));
    return dir;
}
test('the gate fails closed, naming the file, on an invalid committed ledger', async () => {
    const forged = mutate((l) => {
        l.proven = true;
        l.entries[1].verdict = 'maybe';
    });
    const dir = await folderWithLedger(forged);
    const r = okproof(['gate', dir]);
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, /ledger-7\.json is not a valid okproof ledger/);
    assert.match(r.out, /verdict must be one of/);
    assert.doesNotMatch(r.out, /TypeError|at .*\.js:\d+/);
});
test('the gate rejects a ledger whose proven flag disagrees with its entries', async () => {
    const dir = await folderWithLedger(mutate((l) => (l.proven = true)));
    const r = okproof(['gate', dir]);
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, /proven says true but entry 7\.2 is failed/);
});
test('the gate rejects a ledger of a newer schema and a null entry without crashing', async () => {
    for (const [forged, want] of [
        [mutate((l) => (l.schemaVersion = 2)), /upgrade okproof/],
        [mutate((l) => (l.entries[0] = null)), /entries\[0\] must be an object/],
    ]) {
        const r = okproof(['gate', await folderWithLedger(forged)]);
        assert.equal(r.status, 1, r.out);
        assert.match(r.out, want);
    }
});
test('report refuses an invalid ledger and keeps the file name in the message', async () => {
    const dir = await folderWithLedger(mutate((l) => (l.entries[0].verdict = 'maybe')));
    const file = join(dir, 'ledger-7.json');
    await assert.rejects(() => readRuns([file]), (e) => e.message.startsWith(file) && /not a valid okproof ledger/.test(e.message) && /verdict must be one of/.test(e.message));
    const r = okproof(['report', '--out', join(dir, 'out.html'), file]);
    assert.notEqual(r.status, 0);
    assert.match(r.out, /ledger-7\.json is not a valid okproof ledger/);
});
test('ingest writes schemaVersion 1 and the result still gates', async () => {
    const root = await mkdtemp(join(tmpdir(), 'okproof-lb-'));
    const dir = join(root, '.okproof');
    await mkdir(dir);
    await writeFile(join(dir, '7.md'), PROOF);
    const xml = join(root, 'junit.xml');
    await writeFile(xml, '<testsuite><testcase name="a [okproof:7.1]"/><testcase name="b [okproof:7.2]"/></testsuite>');
    assert.match(okproof(['ingest', xml, dir]).out, /2\/2 criteria met, proven/);
    const written = JSON.parse(await readFile(join(dir, 'ledger-7.json'), 'utf8'));
    assert.equal(written.schemaVersion, 1);
    assert.equal(validateLedger(written).ok, true);
    assert.equal(okproof(['gate', dir]).status, 0);
});
