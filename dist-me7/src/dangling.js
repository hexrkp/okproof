// Dangling tags seen from a test run: tests that claim a criterion no proof file
// lists (a typo, a deleted criterion, a tag copied from another issue). `okproof
// lint` finds them in source; this finds them in the results ingest and gate read.
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { claimedCriteria, parseProof } from './proof.js';
/** Every criterion id in every proof file of every folder. Unreadable proof files are skipped (okproof check reports them). */
export async function knownCriterionIds(dirs) {
    const known = new Set();
    for (const dir of dirs) {
        let names;
        try {
            names = await readdir(dir);
        }
        catch {
            continue;
        }
        for (const n of names.filter((x) => x.endsWith('.md') && !x.startsWith('ledger-'))) {
            try {
                for (const c of parseProof(await readFile(join(dir, n), 'utf8')).criteria)
                    known.add(c.id);
            }
            catch {
                /* reported elsewhere */
            }
        }
    }
    return known;
}
export function danglingTags(outcomes, known) {
    const found = new Map();
    for (const o of outcomes) {
        for (const id of new Set(claimedCriteria(o.title))) {
            if (known.has(id))
                continue;
            const list = found.get(id) ?? [];
            if (list.length < 5)
                list.push(o.title);
            found.set(id, list);
        }
    }
    return [...found].map(([id, tests]) => ({ id, tests })).sort((a, b) => (a.id < b.id ? -1 : 1));
}
/** One warning line per dangling tag. Warnings only: a stray tag never fails the gate by itself. */
export function danglingWarnings(tags) {
    return tags.map((t) => `warning: a test claims criterion ${t.id}, which no proof file lists (typo, or a deleted criterion?): ${t.tests[0]}${t.tests.length > 1 ? ` (+${t.tests.length - 1} more)` : ''}`);
}
