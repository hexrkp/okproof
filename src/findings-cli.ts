// `okproof verify-findings <file>`: see verify-findings.ts and docs/review-findings.md.
import { readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from './argv.js';
import { DEFAULT_BLOCKING, isBlocking, isSeverityName, parseFindings, renderFindingsJson, renderFindingsMarkdown, verifyFindings, type VerifyFindingsOptions } from './verify-findings.js';
import type { Action } from './verify/actions.js';

const USAGE = 'Usage: okproof verify-findings <findings.json|findings.md> [--base <ref>] [--allow-commands] [--url <appUrl>] [--blocking-severity low|medium|high|critical] [--cwd <dir>] [--fuzz n] [--json] [--json-out <file>] [--md-out <file>]';

/** Replays recorded actions in a fresh browser and counts failed assertions. Loaded only when a finding needs it. */
async function replayActions(actions: Action[], baseUrl: string): Promise<{ assertions: number; failed: number }> {
  const { freshReplay } = await import('./verify/run.js');
  const { result } = await freshReplay(actions, { baseUrl, chrome: process.env.OKPROOF_CHROME });
  return { assertions: result.assertionFailed.size, failed: [...result.assertionFailed.values()].filter(Boolean).length };
}

export async function runVerifyFindingsCli(list: string[], log: (l: string) => void = (l) => console.log(l)): Promise<number> {
  let p;
  try {
    p = parseArgs(list, { valued: ['base', 'url', 'blocking-severity', 'cwd', 'fuzz', 'json-out', 'md-out'], bool: ['allow-commands', 'json'] });
  } catch (e) {
    console.error(`${(e as Error).message} ${USAGE}`);
    return 2;
  }
  const file = p.positional[0];
  if (!file) {
    console.error(`Name the findings file. ${USAGE}`);
    return 2;
  }
  const sev = p.values.get('blocking-severity') ?? DEFAULT_BLOCKING;
  if (!isSeverityName(sev)) {
    console.error(`--blocking-severity must be low, medium, high or critical, got "${sev}".`);
    return 2;
  }
  const fuzzRaw = p.values.get('fuzz');
  if (fuzzRaw !== undefined && !/^\d{1,4}$/.test(fuzzRaw)) {
    console.error('--fuzz needs a whole number of lines.');
    return 2;
  }
  let findings;
  try {
    findings = parseFindings(await readFile(file, 'utf8'), file);
  } catch (e) {
    console.error((e as Error).message);
    return 2;
  }
  const opts: VerifyFindingsOptions = {
    cwd: p.values.get('cwd'),
    base: p.values.get('base'),
    allowCommands: p.switches.has('allow-commands'),
    url: p.values.get('url'),
    blockingSeverity: sev,
    ...(fuzzRaw !== undefined ? { fuzz: Number(fuzzRaw) } : {}),
    replayActions,
  };
  const results = await verifyFindings(findings, opts);
  const json = renderFindingsJson(results, sev);
  const md = renderFindingsMarkdown(results, sev);
  const jsonOut = p.values.get('json-out');
  const mdOut = p.values.get('md-out');
  if (jsonOut) await writeFile(jsonOut, json);
  if (mdOut) await writeFile(mdOut, md);
  log(p.switches.has('json') ? json : md.trimEnd());
  return results.some((r) => isBlocking(r, sev)) ? 1 : 0;
}
