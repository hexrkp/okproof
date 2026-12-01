// `okproof tamper-check --base <ref>`: what a pull request did to the tests.
import { takeValues } from './args.js';
import { resolveCriteriaBaseInfo } from './criteria-diff.js';
import { describeTamper, tamperCheck, TEST_CHANGE_OVERRIDE_LABEL } from './tamper.js';
import { repoRoot } from './worktree.js';
export const TAMPER_JSON_VERSION = 1;
/** Exit 0: nothing that fails (or allowed). 1: a test change a reviewer must look at. 2: bad usage or no git. */
export function runTamperCheck(list, cwd = process.cwd()) {
    try {
        const b = takeValues(list, 'base');
        const json = b.rest.includes('--json');
        const allow = b.rest.includes('--allow-test-change');
        const baseRef = b.values[0];
        if (baseRef === undefined) {
            console.error('okproof tamper-check needs --base <ref>, the branch the pull request merges into (for example origin/main).');
            return 2;
        }
        const root = repoRoot(cwd);
        const info = resolveCriteriaBaseInfo(root, baseRef);
        const baseSha = info.sha;
        if (info.note)
            console.error(`okproof: ${info.note}`);
        const { findings, more } = tamperCheck(root, baseSha);
        const errors = findings.filter((f) => f.severity === 'error');
        const ok = errors.length === 0 || allow;
        if (json) {
            console.log(JSON.stringify({ schemaVersion: TAMPER_JSON_VERSION, command: 'tamper-check', ok, base: baseSha, allowed: allow, findings, more }));
        }
        else if (findings.length === 0) {
            console.log('okproof: no test was deleted, skipped, narrowed to .only, or had a snapshot rewritten, and no exit(0) shortcut was added.');
        }
        else {
            console.log(`okproof: ${findings.length + more} change${findings.length + more === 1 ? '' : 's'} to the tests, ${errors.length} that can make a criterion pass without proving it.`);
            for (const f of findings)
                console.log(`  ${f.severity === 'error' ? '!' : '-'} ${describeTamper(f)}`);
            if (more > 0)
                console.log(`  ... and ${more} more`);
            if (errors.length > 0)
                console.log(allow ? 'Test changes allowed by --allow-test-change.' : `A reviewer must approve these: label the pull request "${TEST_CHANGE_OVERRIDE_LABEL}", or pass --allow-test-change.`);
        }
        return ok ? 0 : 1;
    }
    catch (e) {
        console.error(e.message);
        return 2;
    }
}
