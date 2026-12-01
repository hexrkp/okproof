// `okproof brief-check <brief.md> [dir] [--strict] [--json]`: see brief-check.ts.
import { realpath } from 'node:fs/promises';
import { readRegularFileCapped } from './proof.js';
import { parseArgs } from './argv.js';
import { briefExit, checkBrief, parseBrief, readCriteria, renderBriefCheck } from './brief-check.js';
/** Largest brief file read (bytes). */
const MAX_BRIEF_BYTES = 2 * 1024 * 1024;
const USAGE = 'Usage: okproof brief-check <brief.md> [dir] [--strict] [--json]';
export async function runBriefCheckCli(list, log = (l) => console.log(l)) {
    let p;
    try {
        p = parseArgs(list, { valued: [], bool: ['strict', 'json'] });
    }
    catch (e) {
        console.error(`${e.message} ${USAGE}`);
        return 2;
    }
    const [briefFile, dir = '.okproof'] = p.positional;
    if (!briefFile) {
        console.error(`Name the brief file. ${USAGE}`);
        return 2;
    }
    let brief;
    let criteria;
    try {
        const r = await readRegularFileCapped(await realpath(briefFile), MAX_BRIEF_BYTES);
        if ('skipped' in r) {
            console.error(`${briefFile} was not read: it ${r.skipped}.`);
            return 2;
        }
        brief = parseBrief(r.text);
        criteria = await readCriteria(dir);
    }
    catch (e) {
        console.error(e.code === 'ENOENT' ? `Cannot read ${e.path ?? 'a file'}.` : e.message);
        return 2;
    }
    if (criteria.length === 0) {
        console.error(`No criteria in ${dir}, so there is nothing to compare with the brief.`);
        return 2;
    }
    if (brief.rules.length === 0)
        log('brief-check: the brief has no must/never/always/shall sentences, so there is nothing to compare. (Rules are found by those words, in English.)');
    const strict = p.switches.has('strict');
    const result = checkBrief(brief, criteria);
    if (p.switches.has('json'))
        log(JSON.stringify({ version: 1, strict, ...result }, null, 2));
    else
        for (const l of renderBriefCheck(result, strict))
            log(l);
    return briefExit(result, strict);
}
