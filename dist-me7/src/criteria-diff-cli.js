// `okproof criteria-diff --base <ref>`: what a pull request did to the acceptance criteria.
import { proofDirs, takeValues } from './args.js';
import { CRITERIA_OVERRIDE_LABEL, describeChange, diffCriteria, proofDirRelative, resolveCriteriaBaseInfo, weakening } from './criteria-diff.js';
import { DEFAULT_MIN_LEVEL } from './evidence.js';
import { repoRoot } from './worktree.js';
export const CRITERIA_DIFF_JSON_VERSION = 1;
/** Exit 0: no weakening (or allowed). 1: a criterion was weakened. 2: bad usage or no git. */
export async function runCriteriaDiff(list, minLevel = DEFAULT_MIN_LEVEL, cwd = process.cwd()) {
    try {
        const b = takeValues(list, 'base');
        const d = takeValues(b.rest, 'dir');
        const json = d.rest.includes('--json');
        const allow = d.rest.includes('--allow-criteria-change');
        const positional = d.rest.filter((a) => !a.startsWith('--'))[0];
        const baseRef = b.values[0];
        if (baseRef === undefined) {
            console.error('okproof criteria-diff needs --base <ref>, the branch the pull request merges into (for example origin/main).');
            return 2;
        }
        const root = repoRoot(cwd);
        const info = resolveCriteriaBaseInfo(root, baseRef);
        const baseSha = info.sha;
        if (info.note)
            console.error(`okproof: ${info.note}`);
        const changes = [];
        for (const dir of proofDirs(d.values, positional))
            changes.push(...(await diffCriteria(root, proofDirRelative(root, dir), baseSha, minLevel)));
        const bad = weakening(changes);
        const ok = bad.length === 0 || allow;
        if (json) {
            console.log(JSON.stringify({ schemaVersion: CRITERIA_DIFF_JSON_VERSION, command: 'criteria-diff', ok, base: baseSha, comparedAgainst: info.comparedAgainst, ...(info.note ? { note: info.note } : {}), allowed: allow, changes }));
        }
        else if (changes.length === 0) {
            console.log('okproof: the acceptance criteria are unchanged from the base.');
        }
        else {
            console.log(`okproof: ${changes.length} change${changes.length === 1 ? '' : 's'} to the acceptance criteria, ${bad.length} that weaken${bad.length === 1 ? 's' : ''} them.`);
            for (const c of changes)
                console.log(`  ${c.weakens ? '!' : '-'} ${describeChange(c)}`);
            if (bad.length > 0)
                console.log(allow ? 'Weakening changes allowed by --allow-criteria-change.' : `A reviewer must approve these: label the pull request "${CRITERIA_OVERRIDE_LABEL}", or pass --allow-criteria-change.`);
        }
        return ok ? 0 : 1;
    }
    catch (e) {
        console.error(e.message);
        return 2;
    }
}
