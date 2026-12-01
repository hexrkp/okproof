import { cleanEnv } from './helpers/clean-env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseProof } from '../src/proof.js';
import { parseEars } from '../src/specs/ears.js';
import { parseOpenSpec } from '../src/specs/openspec.js';
import { parseSpec } from '../src/specs/spec.js';
import { parseSpecKit } from '../src/specs/speckit.js';
import { withoutComments } from '../src/specs/common.js';
import { SPEC_FORMATS, specCriteria, specCriteriaBody } from '../src/specs/index.js';
const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
const FENCE = '```';
const EARS = [
    '# Requirements Document',
    '',
    '## Introduction',
    'Members manage their profile.',
    '',
    '## Requirements',
    '',
    '### Requirement 1',
    '',
    '**User Story:** As a member, I want to sign in, so that I can see my data.',
    '',
    '#### Acceptance Criteria',
    '',
    '1. WHEN a member submits valid credentials THEN the system SHALL open the dashboard',
    '2. WHEN a member submits a wrong password THEN the system SHALL show an error',
    '   and keep the form',
    '3. IF the account is locked THEN the system SHALL refuse the sign in',
    '',
    '### Requirement 2: Profile',
    '',
    '#### Acceptance Criteria',
    '',
    '1. WHILE a save is running the system SHALL disable the save button',
    '2. WHERE dark mode is enabled THE SYSTEM SHALL use the dark palette',
    '3. THE SYSTEM SHALL keep the last saved copy',
    '4. The note above is not a criterion.',
    '',
    'Example of the format:',
    '',
    FENCE,
    '### Requirement 9',
    '1. WHEN fake THEN the system SHALL be ignored',
    FENCE,
    '',
].join('\n');
const OPENSPEC = [
    '# Delta for Auth',
    '',
    '## ADDED Requirements',
    '',
    '### Requirement: Session expiry',
    'The system SHALL expire idle sessions.',
    '',
    '#### Scenario: Idle session',
    '- **WHEN** a session is idle for 30 minutes',
    '- **THEN** the session is closed',
    '- **AND** the member sees the sign-in page',
    '',
    '#### Scenario: Active session',
    '- **WHEN** a member clicks',
    '- **THEN** the timer restarts',
    '',
    '## MODIFIED Requirements',
    '',
    '### Requirement: Two factor',
    '',
    '#### Scenario: Code accepted',
    '- **GIVEN** 2FA is on',
    '- **WHEN** a valid code is entered',
    '- **THEN** access is granted',
    '',
    '## REMOVED Requirements',
    '',
    '### Requirement: Legacy login',
    '**Reason**: replaced',
    '',
    '#### Scenario: Old form',
    '- **WHEN** x',
    '- **THEN** y',
    '',
    FENCE,
    '#### Scenario: Fake',
    '- **WHEN** fake',
    '- **THEN** ignored',
    FENCE,
    '',
].join('\n');
const SPECKIT = [
    '# Feature Specification: Sign in',
    '',
    '## User Scenarios & Testing',
    '',
    '### User Story 1 - Sign in (Priority: P1)',
    '',
    '**Acceptance Scenarios**:',
    '',
    '1. **Given** a registered member, **When** they submit valid credentials, **Then** they see the dashboard',
    '2. **Given** a registered member, **When** they submit a wrong password, **Then** an error is shown',
    '',
    '### User Story 2 - Reset password (Priority: P2)',
    '',
    '1. **Given** a member who forgot the password, **When** they request a reset, **Then** an email is sent',
    '',
    '### Edge Cases',
    '',
    '- What happens when the email is unknown?',
    '',
    '## Requirements',
    '',
    '### Functional Requirements',
    '',
    '- **FR-001**: System MUST let a member sign in with email and password',
    '- **FR-002**: System MUST lock an account after five failed attempts [NEEDS CLARIFICATION: lock time]',
    '',
    '### Success Criteria',
    '',
    '- **SC-001**: Members sign in within 10 seconds',
    '',
    '~~~',
    '- **FR-099**: System MUST be ignored',
    '~~~',
    '',
].join('\n');
const SPEC = [
    '# Spec',
    '',
    '## Login',
    '',
    '- [LOGIN-1] A member MUST be able to sign in with an email and a password.',
    '- [LOGIN-2]: The system SHALL lock an account after five failed attempts.',
    '- Passwords must never be written to a log.',
    '- This is only a note.',
    '',
    '## Uploads',
    '',
    '1. Files over 10 MB shall be rejected.',
    '- [ ] The list MUST show the file size.',
    '',
    FENCE + 'md',
    '- [FAKE-1] This MUST be ignored.',
    FENCE,
    '',
].join('\n');
const long = (n) => 'a '.repeat(n);
const CASES = [
    {
        format: 'ears',
        parse: parseEars,
        fixture: EARS,
        expected: [
            { id: 'r1-1', text: 'WHEN a member submits valid credentials THEN the system SHALL open the dashboard' },
            { id: 'r1-2', text: 'WHEN a member submits a wrong password THEN the system SHALL show an error and keep the form' },
            { id: 'r1-3', text: 'IF the account is locked THEN the system SHALL refuse the sign in' },
            { id: 'r2-1', text: 'WHILE a save is running the system SHALL disable the save button' },
            { id: 'r2-2', text: 'WHERE dark mode is enabled THE SYSTEM SHALL use the dark palette' },
            { id: 'r2-3', text: 'THE SYSTEM SHALL keep the last saved copy' },
        ],
        duplicate: '### Requirement 1\n1. WHEN a THEN the system SHALL b\n### Requirement 1\n1. WHEN c THEN the system SHALL d\n',
        edit: ['open the dashboard', 'open the home page'],
        longLine: (l) => `### Requirement 1\n1. WHEN ${l} THEN the system SHALL x\n`,
        many: (n) => '### Requirement 1\n' + Array.from({ length: n }, () => '1. WHEN a THEN the system SHALL b').join('\n'),
        expectedMany: (n) => n,
        noCriteriaMessage: /No criteria found\. Expected EARS/,
    },
    {
        format: 'openspec',
        parse: parseOpenSpec,
        fixture: OPENSPEC,
        expected: [
            { id: 'session-expiry-idle-session', text: 'Idle session: WHEN a session is idle for 30 minutes THEN the session is closed AND the member sees the sign-in page' },
            { id: 'session-expiry-active-session', text: 'Active session: WHEN a member clicks THEN the timer restarts' },
            { id: 'two-factor-code-accepted', text: 'Code accepted: GIVEN 2FA is on WHEN a valid code is entered THEN access is granted' },
        ],
        duplicate: '### Requirement: A\n#### Scenario: One\n- **WHEN** x\n#### Scenario: One\n- **WHEN** y\n',
        edit: ['a member clicks', 'a member taps'],
        longLine: (l) => `### Requirement: R\n#### Scenario: S\n- **WHEN** ${l}\n- **THEN** ok\n`,
        many: (n) => Array.from({ length: n }, (_, i) => `#### Scenario: s${i}\n- **WHEN** a`).join('\n'),
        expectedMany: (n) => n,
        noCriteriaMessage: /No criteria found\. Expected OpenSpec/,
    },
    {
        format: 'speckit',
        parse: parseSpecKit,
        fixture: SPECKIT,
        expected: [
            { id: 'us1-1', text: 'Given a registered member, When they submit valid credentials, Then they see the dashboard' },
            { id: 'us1-2', text: 'Given a registered member, When they submit a wrong password, Then an error is shown' },
            { id: 'us2-1', text: 'Given a member who forgot the password, When they request a reset, Then an email is sent' },
            { id: 'fr-001', text: 'FR-001: System MUST let a member sign in with email and password' },
            { id: 'fr-002', text: 'FR-002: System MUST lock an account after five failed attempts [NEEDS CLARIFICATION: lock time]' },
        ],
        duplicate: '- **FR-001**: System MUST a\n- **FR-001**: System MUST b\n',
        edit: ['five failed attempts', 'three failed attempts'],
        longLine: (l) => `- **FR-001**: System MUST ${l}\n1. **Given** ${l} **When** x **Then** y\n`,
        many: (n) => Array.from({ length: n }, (_, i) => `- **FR-${i}**: System MUST x`).join('\n'),
        expectedMany: (n) => n,
        noCriteriaMessage: /No criteria found\. Expected Spec Kit/,
    },
    {
        format: 'spec',
        parse: parseSpec,
        fixture: SPEC,
        expected: [
            { id: 'login-1', text: 'A member MUST be able to sign in with an email and a password.' },
            { id: 'login-2', text: 'The system SHALL lock an account after five failed attempts.' },
            { id: 'passwords-must-never-be-written-to-a-log', text: 'Passwords must never be written to a log.' },
            { id: 'files-over-10-mb-shall-be-rejected', text: 'Files over 10 MB shall be rejected.' },
            { id: 'the-list-must-show-the-file-size', text: 'The list MUST show the file size.' },
        ],
        duplicate: '- [A-1] x MUST y\n- [a-1] z SHALL w\n',
        edit: ['sign in with an email', 'sign in with a phone number'],
        longLine: (l) => `- ${l} MUST ${l}\n`,
        many: (n) => Array.from({ length: n }, (_, i) => `- [R-${i}] A MUST b`).join('\n'),
        expectedMany: (n) => n,
        noCriteriaMessage: /No criteria found\. Expected list items that contain MUST or SHALL/,
    },
];
for (const c of CASES) {
    test(`${c.format}: ids and texts from a realistic spec, fenced examples ignored`, () => {
        assert.deepEqual(c.parse(c.fixture), c.expected);
        assert.deepEqual(specCriteria(c.fixture, c.format), c.expected);
        assert.ok(!specCriteriaBody(c.fixture, c.format).includes('ignored'));
    });
    test(`${c.format}: the checkbox lines go through parseProof, and every id has a letter`, () => {
        const body = specCriteriaBody(c.fixture, c.format);
        const proof = parseProof(`## #9 T\n${body}`);
        assert.deepEqual(proof.criteria.map((x) => x.stableId), c.expected.map((x) => x.id));
        for (const x of proof.criteria)
            assert.match(x.stableId, /^(?=.*[a-z])[a-z0-9-]+$/);
        assert.deepEqual(proof.criteria.map((x) => x.text), c.expected.map((x) => x.text));
    });
    test(`${c.format}: two criteria with one id are an error that names both`, () => {
        assert.throws(() => specCriteriaBody(c.duplicate, c.format), /Two criteria share the id ".+" \(".+" and ".+"\)/);
    });
    test(`${c.format}: a text with no criteria says what was expected`, () => {
        assert.throws(() => specCriteriaBody('Just some prose.\n\n- a list item\n', c.format), c.noCriteriaMessage);
        assert.throws(() => specCriteriaBody(`~~~~~~\n${c.fixture}\n~~~~~~\n`, c.format), c.noCriteriaMessage);
    });
    test(`${c.format}: hostile input is read in linear time`, () => {
        const t0 = Date.now();
        assert.deepEqual(c.parse(' '.repeat(200_000)), []);
        assert.deepEqual(c.parse('\n'.repeat(100_000)), []);
        assert.equal(c.parse(c.longLine(long(100_000))).length >= 1, true);
        const n = 100_000 / (c.format === 'openspec' ? 2 : 1);
        assert.equal(c.parse(c.many(n)).length, c.expectedMany(n));
        assert.ok(Date.now() - t0 < 20_000, `took ${Date.now() - t0} ms`);
    });
    test(`okproof sync --from ${c.format} writes the proof file, --check is clean, and an edited spec fails --check`, async () => {
        const dir = await mkdtemp(join(tmpdir(), `okproof-from-${c.format}-`));
        await writeFile(join(dir, 'spec.md'), c.fixture);
        const env = cleanEnv({ OKPROOF_NO_COMMENT: '1' });
        const base = ['sync', '--issue', '7', '--from', c.format, '--body-file', 'spec.md', '--title', 'Spec'];
        const run = (extra = []) => spawnSync(process.execPath, [cli, ...base, ...extra], { cwd: dir, encoding: 'utf8', env });
        const w = run();
        assert.equal(w.status, 0, w.stdout + w.stderr);
        const proof = parseProof(await readFile(join(dir, '.okproof', '7.md'), 'utf8'));
        assert.deepEqual(proof.criteria.map((x) => x.id), c.expected.map((x) => `7.${x.id}`));
        assert.equal(run(['--check']).status, 0);
        await writeFile(join(dir, 'spec.md'), c.fixture.replace(c.edit[0], c.edit[1]));
        const drift = run(['--check']);
        assert.equal(drift.status, 1, drift.stdout + drift.stderr);
        assert.match(drift.stderr, /out of date/);
        // a spec with nothing in it is refused with the format's own message
        await writeFile(join(dir, 'spec.md'), 'nothing here\n');
        const none = run();
        assert.equal(none.status, 2);
        assert.match(none.stderr, new RegExp(`--from ${c.format}: No criteria found`));
    });
    test(`okproof sync --from ${c.format} --push is refused before anything is sent to GitHub`, async () => {
        const dir = await mkdtemp(join(tmpdir(), `okproof-from-push-${c.format}-`));
        const env = cleanEnv({ OKPROOF_NO_COMMENT: '1', GITHUB_REPOSITORY: 'okproof/okproof', GITHUB_TOKEN: 'x', GITHUB_API_URL: 'http://127.0.0.1:1' });
        const r = spawnSync(process.execPath, [cli, 'sync', '--issue', '9', '--from', c.format, '--push'], { cwd: dir, encoding: 'utf8', env });
        assert.equal(r.status, 2);
        assert.match(r.stderr, /--from builds criteria from a spec, so it cannot be combined with --push/);
        assert.doesNotMatch(r.stderr, /ECONNREFUSED|fetch failed/i);
    });
}
test('an unknown format lists the valid ones, in the library and on the command line', async () => {
    assert.deepEqual(SPEC_FORMATS, ['ears', 'openspec', 'speckit', 'spec']);
    assert.throws(() => specCriteriaBody('x', 'nope'), /Unknown format "nope"\. Use one of: ears, openspec, speckit, spec\./);
    assert.throws(() => specCriteriaBody('x', '__proto__'), /Unknown format/);
    const dir = await mkdtemp(join(tmpdir(), 'okproof-from-unknown-'));
    const env = cleanEnv({ OKPROOF_NO_COMMENT: '1' });
    const r = spawnSync(process.execPath, [cli, 'sync', '--issue', '9', '--from', 'nope', '--body-file', 'x.md'], { cwd: dir, encoding: 'utf8', env });
    assert.equal(r.status, 2);
    assert.match(r.stderr, /--from: unknown format "nope"\. Use one of: ears, openspec, speckit, spec\./);
    const both = spawnSync(process.execPath, [cli, 'sync', '--issue', '9', '--from', 'ears', '--table', 'Cases', '--body-file', 'x.md'], { cwd: dir, encoding: 'utf8', env });
    assert.equal(both.status, 2);
    assert.match(both.stderr, /--from and --table/);
});
test('ids that would be only digits still get a letter', () => {
    assert.deepEqual(parseOpenSpec('### Requirement: 2\n#### Scenario: 1\n- **WHEN** a\n').map((x) => x.id), ['sc-2-1']);
    assert.deepEqual(parseSpec('- [7] The app MUST work\n- [1-2] It SHALL also work\n').map((x) => x.id), ['req-7', 'req-1-2']);
    assert.deepEqual(parseEars('### Requirement 1.2\n1. WHEN a THEN the system SHALL b\n').map((x) => x.id), ['r1-2-1']);
    assert.deepEqual(parseEars('1. WHEN a THEN the system SHALL b\n').map((x) => x.id), ['ac-1']);
});
test('fences close only with the same character and at least as many: a shorter or different marker does not end one', () => {
    const body = ['````', '```', '- [A-1] x MUST y', '````', '- [B-1] real MUST be read', '~~~', '```', '- [C-1] fenced MUST stay', '~~~', '- [D-1] also real MUST be read'].join('\n');
    assert.deepEqual(parseSpec(body).map((x) => x.id), ['b-1', 'd-1']);
});
test('CRLF files give the same criteria as LF files', () => {
    for (const c of CASES)
        assert.deepEqual(c.parse(c.fixture.split('\n').join('\r\n')), c.expected);
});
test('positional spec ids: an inserted criterion gets a clear error, a deleted first one a warning', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'okproof-from-shift-'));
    const env = cleanEnv({ OKPROOF_NO_COMMENT: '1' });
    const run = (file, extra = []) => spawnSync(process.execPath, [cli, 'sync', '--issue', '5', '--from', 'ears', '--title', 'T', '--body-file', file, ...extra], { cwd: dir, encoding: 'utf8', env });
    const head = '### Requirement 1\n';
    const one = '1. WHEN a THEN the system SHALL one\n';
    const two = '2. WHEN b THEN the system SHALL two\n';
    await writeFile(join(dir, 'a.md'), head + one + two);
    assert.equal(run('a.md').status, 0);
    // an inserted criterion shifts the ids of the later ones
    await writeFile(join(dir, 'b.md'), head + one + '2. WHEN new THEN the system SHALL be inserted\n3. WHEN b THEN the system SHALL two\n');
    const inserted = run('b.md');
    assert.equal(inserted.status, 2, inserted.stdout + inserted.stderr);
    assert.match(inserted.stderr, /--from ears: .*duplicate criterion id "r1-2".*ids shifted.*Delete .*5\.md/);
    // deleting the first leaves the kept criterion with its old id: sync says so
    await writeFile(join(dir, 'c.md'), head + '1. WHEN b THEN the system SHALL two\n');
    const deleted = run('c.md');
    assert.equal(deleted.status, 0, deleted.stdout + deleted.stderr);
    assert.match(deleted.stderr, /keeps id "r1-2".*now implies "r1-1"/);
    assert.match(await readFile(join(dir, '.okproof', '5.md'), 'utf8'), /\{#r1-2\} WHEN b/);
});
test('Spec Kit: edge cases and success criteria are not read, and end the user story they follow', () => {
    const spec = [
        '### User Story 1 - Sign in (Priority: P1)',
        '#### Acceptance Scenarios',
        '1. **Given** a member, **When** they sign in, **Then** they see the dashboard',
        '### Edge Cases',
        '- **Given** a locked account, **When** they sign in, **Then** they are told why',
        '### Success Criteria',
        '- **SC-001**: Sign in takes under two seconds',
        '### User Story 2 - Sign out (Priority: P2)',
        '1. **Given** a member, **When** they sign out, **Then** they see the sign-in page',
        '',
    ].join('\n');
    const out = parseSpecKit(spec);
    assert.deepEqual(out.map((c) => c.id), ['us1-1', 'us2-1'], 'the edge case is not a criterion, and story 2 numbers from 1');
    assert.ok(!out.some((c) => c.text.includes('locked account')));
});
test('HTML comments are not content: a commented-out MUST is not a requirement, in every adapter', () => {
    const ears = ['### Requirement 1', '1. WHEN a member signs in THEN the system SHALL open the dashboard', '<!-- 2. WHEN a member signs out THEN the system SHALL close the session -->', '<!--', '3. WHEN something else THEN the system SHALL do it', '-->', '4. WHEN a member is locked THEN the system SHALL say so', ''].join('\n');
    const e = parseEars(ears);
    assert.deepEqual(e.map((c) => c.id), ['r1-1', 'r1-2'], 'only the two live criteria, numbered without a gap');
    assert.ok(e.every((c) => !c.text.includes('signs out') && !c.text.includes('something else')));
    assert.deepEqual(parseSpec('- The system MUST keep data\n<!-- - The system MUST delete it -->\n').map((c) => c.text), ['The system MUST keep data']);
    assert.deepEqual(parseSpecKit('- **FR-001**: System MUST sign in\n<!-- - **FR-002**: System MUST sign out -->\n').map((c) => c.id), ['fr-001']);
});
test('withoutComments: one line, a comment that spans lines, an unclosed one, and text around a comment', () => {
    assert.deepEqual(withoutComments('a <!-- b --> c', false), { text: 'a  c', inComment: false });
    assert.deepEqual(withoutComments('a <!-- b', false), { text: 'a ', inComment: true });
    assert.deepEqual(withoutComments('still hidden', true), { text: '', inComment: true });
    assert.deepEqual(withoutComments('end --> shown', true), { text: ' shown', inComment: false });
    assert.deepEqual(withoutComments('<!-- a --><!-- b -->x', false), { text: 'x', inComment: false });
    const t0 = Date.now();
    withoutComments('<!--'.repeat(300_000), false);
    withoutComments('-->'.repeat(300_000), true);
    assert.ok(Date.now() - t0 < 2000, 'linear on hostile input');
});
test('EARS: a long "Requirement 3: title" line still starts a requirement; long prose that merely begins with the word does not', () => {
    const longTitle = 'Requirement 3: ' + 'a member can sign in with every supported method '.repeat(6);
    const prose = 'Requirement 4 is described in the long appendix at the end of this document, which explains the background of every term used here and why each choice was made, so read that first before relying on the numbering below.';
    const e = parseEars([longTitle, '1. WHEN a member signs in THEN the system SHALL open the dashboard', prose, '2. WHEN a member signs out THEN the system SHALL close the session', ''].join('\n'));
    assert.deepEqual(e.map((c) => c.id), ['r3-1', 'r3-2'], 'the long titled line is the boundary; the long prose line is not');
});
