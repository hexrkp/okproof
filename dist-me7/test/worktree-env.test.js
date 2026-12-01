import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runShell } from '../src/worktree.js';
import { scrubEnv } from '../src/scrub-env.js';
import { scrubEnv as reExported } from '../src/verify-findings.js';
const SHOW = `node -e "console.log('[' + (process.env.OKPROOF_TEST_API_TOKEN || 'none') + '|' + (process.env.OKPROOF_TEST_PLAIN || 'none') + '|' + process.env.OKPROOF_SIDE + ']')"`;
test('scrubEnv drops secret-looking names and keeps ordinary ones; verify-findings re-exports it', () => {
    const out = scrubEnv({ PATH: '/bin', GITHUB_TOKEN: 'a', my_api_key: 'b', NPM_CONFIG_X: 'c', AWS_REGION: 'd', DATABASE_URL: 'e', Path: 'p' });
    assert.deepEqual(Object.keys(out).sort(), ['DATABASE_URL', 'PATH', 'Path']);
    assert.equal(reExported, scrubEnv);
});
test('runShell does not hand secret-looking variables to the test command, unless OKPROOF_INHERIT_ENV=1', async () => {
    const before = { token: process.env.OKPROOF_TEST_API_TOKEN, plain: process.env.OKPROOF_TEST_PLAIN, inherit: process.env.OKPROOF_INHERIT_ENV };
    process.env.OKPROOF_TEST_API_TOKEN = 'hunter2';
    process.env.OKPROOF_TEST_PLAIN = 'visible';
    delete process.env.OKPROOF_INHERIT_ENV;
    try {
        const scrubbed = await runShell(SHOW, process.cwd(), 'head', 30000);
        assert.equal(scrubbed.exitCode, 0, scrubbed.outputTail);
        assert.match(scrubbed.outputTail, /\[none\|visible\|head\]/);
        process.env.OKPROOF_INHERIT_ENV = '1';
        const inherited = await runShell(SHOW, process.cwd(), 'base', 30000);
        assert.match(inherited.outputTail, /\[hunter2\|visible\|base\]/);
    }
    finally {
        for (const [k, v] of [['OKPROOF_TEST_API_TOKEN', before.token], ['OKPROOF_TEST_PLAIN', before.plain], ['OKPROOF_INHERIT_ENV', before.inherit]]) {
            if (v === undefined)
                delete process.env[k];
            else
                process.env[k] = v;
        }
    }
});
