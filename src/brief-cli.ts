// `okproof brief-check <brief.md> [dir] [--strict] [--json]`: see brief-check.ts.
import { readFile } from 'node:fs/promises';
import { parseArgs } from './argv.js';
import { briefExit, checkBrief, parseBrief, readCriteria, renderBriefCheck } from './brief-check.js';

const USAGE = 'Usage: okproof brief-check <brief.md> [dir] [--strict] [--json]';

export async function runBriefCheckCli(list: string[], log: (l: string) => void = (l) => console.log(l)): Promise<number> {
  let p;
  try {
    p = parseArgs(list, { valued: [], bool: ['strict', 'json'] });
  } catch (e) {
    console.error(`${(e as Error).message} ${USAGE}`);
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
    brief = parseBrief(await readFile(briefFile, 'utf8'));
    criteria = await readCriteria(dir);
  } catch (e) {
    console.error((e as NodeJS.ErrnoException).code === 'ENOENT' ? `Cannot read ${(e as NodeJS.ErrnoException).path ?? 'a file'}.` : (e as Error).message);
    return 2;
  }
  if (criteria.length === 0) {
    console.error(`No criteria in ${dir}, so there is nothing to compare with the brief.`);
    return 2;
  }
  if (brief.rules.length === 0) log('brief-check: the brief has no must/never/always/shall sentences, so there is nothing to compare. (Rules are found by those words, in English.)');
  const strict = p.switches.has('strict');
  const result = checkBrief(brief, criteria);
  if (p.switches.has('json')) log(JSON.stringify({ version: 1, strict, ...result }, null, 2));
  else for (const l of renderBriefCheck(result, strict)) log(l);
  return briefExit(result, strict);
}
