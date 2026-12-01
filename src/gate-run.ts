// `okproof gate`: the command behind the merge gate. It gates each proof folder on
// its own ledgers (never mixing two folders' ledgers), prints one result, and can
// publish the same result as a GitHub check run.
import { readdir } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { buildCheckOutput, proofLocations, publishCheck, repoPath, type CheckGroup } from './checks.js';
import { runUrl, type RunEnv } from './comment.js';
import { danglingTags, danglingWarnings, knownCriterionIds } from './dangling.js';
import type { EvidenceLevel } from './evidence.js';
import { evaluateGate, readReplays, type ReplayResults } from './gate.js';
import { parseLedgerText, type Ledger } from './ledger.js';
import { loadResults, type LoadedResults } from './results-merge.js';
import type { TagScope } from './tag-scope.js';
import { applyTagScope } from './tag-scope.js';
import { ledgersFromResults, parseGateArgs, proofNameProblems, requiredIssueProblems, unboundLedgerWarnings, type GateArgs, type LintRequest } from './trust.js';
import { parseProof, readJsonFileSafe, readProofFileSafe } from './proof.js';
import { proofDirRelative, resolveCriteriaBaseInfo } from './criteria-diff.js';
import { repoRoot } from './worktree.js';

export const GATE_JSON_VERSION = 1;

export interface RunGateOptions {
  format?: string;
  strictAssertions?: boolean;
  lint?: LintRequest;
  minLevel?: EvidenceLevel;
  proofMatchesBase?: boolean;
  tagScope?: TagScope;
  allowQuarantined?: boolean;
  /** Print one JSON document on stdout and nothing else (other lines go to stderr). */
  json?: boolean;
  /** Publish a GitHub check run (the Action sets it; outside GitHub Actions it does nothing). */
  checks?: boolean;
}

interface DirResult {
  dir: string;
  ok: boolean;
  problems: string[];
  notes: string[];
  ledgers?: Ledger[];
}

/** Ledgers a folder already holds on disk, for a gate run without --results. */
async function committedLedgers(dir: string): Promise<Ledger[]> {
  const out: Ledger[] = [];
  let names: string[] = [];
  try {
    names = (await readdir(dir)).filter((n) => n.startsWith('ledger-') && n.endsWith('.json')).sort();
  } catch {
    return out;
  }
  for (const n of names) {
    try {
      const r = await readJsonFileSafe(join(dir, n));
      // An invalid ledger is left out of this list; evaluateGate reads the same file and fails the gate with the reasons.
      if ('text' in r) {
        const parsed = parseLedgerText(r.text);
        if (parsed.ok) out.push(parsed.ledger);
      }
    } catch {
      /* evaluateGate reports it */
    }
  }
  return out;
}

/** Issues that appear in more than one folder: outcomes are merged across folders, so an id must mean one thing. */
async function duplicateIssues(dirs: string[]): Promise<string[]> {
  const where = new Map<string, string[]>();
  for (const dir of dirs) {
    let names: string[] = [];
    try {
      names = (await readdir(dir)).filter((n) => n.endsWith('.md') && !n.startsWith('ledger-'));
    } catch {
      continue;
    }
    for (const n of names) {
      try {
        const r = await readProofFileSafe(join(dir, n));
        if ('skipped' in r) continue;
        const issue = parseProof(r.text).issue;
        where.set(issue, [...(where.get(issue) ?? []), dir]);
      } catch {
        /* reported by the gate */
      }
    }
  }
  return [...where].filter(([, d]) => new Set(d).size > 1).map(([issue, d]) => `#${issue} has a proof file in more than one folder (${[...new Set(d)].join(', ')}). Each issue needs exactly one proof file.`);
}

export async function runGate(list: string[], opts: RunGateOptions): Promise<number> {
  let a: GateArgs;
  try {
    a = parseGateArgs(list);
  } catch (e) {
    console.error((e as Error).message);
    return 2;
  }
  const json = opts.json === true || a.json;
  // In JSON mode stdout is exactly one document; everything else is stderr.
  const say = (line: string): void => (json ? console.error(line) : console.log(line));
  if (opts.lint && a.results.length === 0) {
    console.error('--lint needs --results: lint marks tests from a test run, and there is no run to mark.');
    return 2;
  }
  if (opts.proofMatchesBase && a.results.length === 0) {
    console.error('--proof-matches-base needs --results: E4 is only attested for a ledger rebuilt from the test results of this job.');
    return 2;
  }
  const allowQuarantined = opts.allowQuarantined === true || a.allowQuarantined;
  const multi = a.dirs.length > 1;
  const warnings: string[] = [];
  const dupes = multi ? await duplicateIssues(a.dirs) : [];

  let loaded: LoadedResults | undefined;
  if (a.results.length > 0) {
    try {
      loaded = await loadResults(a.results, { format: opts.format });
    } catch (e) {
      console.error(`Could not read test results from ${a.results.join(', ')}: ${(e as Error).message}`);
      return 2;
    }
  }

  let replays: ReplayResults | undefined;
  if (a.replays !== undefined) {
    try {
      replays = await readReplays(a.replays);
    } catch (e) {
      console.error((e as Error).message);
      return 2;
    }
  }

  let criteriaRoot: string | undefined;
  let criteriaBase: string | undefined;
  if (a.base !== undefined) {
    try {
      criteriaRoot = repoRoot(process.cwd());
      const info = resolveCriteriaBaseInfo(criteriaRoot, a.base);
      criteriaBase = info.sha;
      if (info.note) console.error(`okproof: ${info.note}`);
    } catch (e) {
      console.error(`--base: ${(e as Error).message}`);
      return 2;
    }
  }

  const results: DirResult[] = [];
  const groups: CheckGroup[] = [];
  const extraProblems: string[] = [...dupes];
  let preparedOutcomes: import('./ledger.js').TestOutcome[] | undefined;
  for (const dir of a.dirs) {
    let ledgers: Ledger[] | undefined;
    const group: CheckGroup = { dir, ledgers: [] };
    if (loaded) {
      try {
        ledgers = await ledgersFromResults(dir, a.results, {
          format: opts.format,
          strictAssertions: opts.strictAssertions,
          lint: opts.lint,
          minLevel: opts.minLevel,
          proofMatchesBase: opts.proofMatchesBase,
          tagScope: opts.tagScope,
          allowQuarantined,
          loaded,
          report: say,
          onLint: (l) => {
            group.locations = new Map();
            for (const f of [...l.weak, ...l.asserting]) for (const id of f.ids) if (!group.locations.has(id)) group.locations.set(id, { file: f.file, line: f.line });
            group.dangling = l.dangling.map((d) => ({ id: d.ids[0]!, file: d.file, line: d.line }));
          },
          onOutcomes: (o) => {
            preparedOutcomes ??= o;
          },
        });
      } catch (e) {
        console.error(`Could not read test results from ${a.results.join(', ')}: ${(e as Error).message}`);
        return 2;
      }
    }
    const result = await evaluateGate(dir, { allowEmpty: a.allowEmpty, requireVerify: a.requireVerify, ledgers, allowPreexisting: a.allowPreexisting, allowUncovered: a.allowUncovered, allowSurvivors: a.allowSurvivors, minLevel: opts.minLevel, replays, requireReplays: a.requireReplays, ...(criteriaRoot && criteriaBase && !a.skipCriteriaCheck ? { criteria: { root: criteriaRoot, dirRel: proofDirRelative(criteriaRoot, dir), baseSha: criteriaBase, allow: a.allowCriteriaChange } } : {}), ...(criteriaRoot && criteriaBase && !a.skipTamperCheck && dir === a.dirs[0] ? { tamper: { root: criteriaRoot, baseSha: criteriaBase, allow: a.allowTestChange } } : {}) });
    const names = await proofNameProblems(dir);
    results.push({ dir, ok: result.ok && names.length === 0, problems: [...result.problems, ...names], notes: result.notes, ...(ledgers ? { ledgers } : {}) });
    group.ledgers = ledgers ?? (await committedLedgers(dir));
    groups.push(group);
    if (!loaded) warnings.push(...(await unboundLedgerWarnings(dir)));
  }
  // A required issue is satisfied by a proof file in any of the folders.
  if (a.requireIssues.length > 0) {
    const present = await presentIssues(a.dirs);
    extraProblems.push(...(await requiredIssueProblems(a.dirs[0]!, a.requireIssues.filter((n) => !present.has(n)))));
  }

  if (loaded) {
    const outcomes = preparedOutcomes ?? applyTagScope(loaded.outcomes, opts.tagScope ?? 'test');
    warnings.push(...danglingWarnings(danglingTags(outcomes, await knownCriterionIds(a.dirs))));
  }

  const problems = [...results.flatMap((r) => (multi ? r.problems.map((p) => `[${r.dir}] ${p}`) : r.problems)), ...extraProblems];
  const ok = results.every((r) => r.ok) && extraProblems.length === 0;
  const notes = results.flatMap((r) => (multi ? r.notes.map((n) => `[${r.dir}] ${n}`) : r.notes));

  let checkLine: string | undefined;
  if (opts.checks === true) {
    const cwd = process.cwd();
    for (const g of groups) {
      g.proofLines = new Map();
      for (const l of g.ledgers) for (const [id, at] of await proofLocations(g.dir, l, cwd)) g.proofLines.set(id, at);
      // Lint paths are relative to the working directory already; anything that is not a repository path is dropped when annotating.
      for (const at of g.locations?.values() ?? []) at.file = repoPath(relative(cwd, resolve(cwd, at.file))) ?? at.file;
    }
    const url = runUrl(process.env as RunEnv);
    const out = buildCheckOutput(groups, { ok, problems }, { runUrl: url });
    const r = await publishCheck(out, undefined, undefined, url);
    checkLine = r.status === 'skipped' ? (r.reason === 'not running in GitHub Actions' ? undefined : `okproof: no check run (${r.reason}); the ledger is in the job summary.`) : `okproof: check run ${r.status} (${r.annotations ?? 0} annotation${r.annotations === 1 ? '' : 's'})`;
  }

  if (json) {
    console.log(
      JSON.stringify({
        schemaVersion: GATE_JSON_VERSION,
        command: 'gate',
        ok,
        problems,
        notes,
        warnings,
        dirs: results.map((r) => ({
          dir: r.dir,
          ok: r.ok,
          problems: r.problems,
          notes: r.notes,
          ...(r.ledgers
            ? {
                ledgers: r.ledgers.map((l) => ({
                  issue: l.issue,
                  title: l.title,
                  proven: l.proven,
                  criteria: l.entries.map((e) => ({ id: e.id, text: e.text, verdict: e.verdict, ...(e.level !== undefined ? { level: e.level } : {}), ...(e.required !== undefined ? { required: e.required } : {}), tests: e.tests.length })),
                })),
              }
            : {}),
        })),
      }),
    );
    if (checkLine) console.error(checkLine);
    return ok ? 0 : 1;
  }
  for (const n of notes) console.log(n);
  for (const w of warnings) console.error(w);
  for (const p of problems) console.error(p);
  if (checkLine) console.log(checkLine);
  return ok ? 0 : 1;
}

/** Issue numbers that have a proof file named for them in any of the folders. */
export async function presentIssues(dirs: string[]): Promise<Set<string>> {
  const have = new Set<string>();
  for (const dir of dirs) {
    try {
      for (const n of await readdir(dir)) if (n.endsWith('.md') && !n.startsWith('ledger-')) have.add(n.slice(0, -'.md'.length));
    } catch {
      /* no folder */
    }
  }
  return have;
}
