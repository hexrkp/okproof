// Criteria-diff guard: what did this pull request do to the acceptance criteria?
//
// The gate judges a pull request against the proof files in the pull request. A change that
// deletes a criterion, rewords it to be easier, lowers its evidence level, adds `pre`, or
// shifts positional ids is therefore judged against the weakened file. This module compares
// the proof files at the base with the ones now, criterion by criterion, and says which
// changes weaken the proof. Pure comparison plus a small git reader; no model, no network.
import { spawnSync } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import { DEFAULT_MIN_LEVEL } from './evidence.js';
import { parseProof, readProofFileSafe, type Criterion, type ProofFile } from './proof.js';
import { realOrResolved } from './worktree.js';

export type ChangeKind = 'added' | 'removed' | 'edited' | 'level-lowered' | 'level-raised' | 'pre-added' | 'pre-removed' | 'verify-dropped' | 'renumbered' | 'file-removed';

export interface CriteriaChange {
  kind: ChangeKind;
  issue: string;
  /** The criterion id at HEAD (or at the base for removed ones). */
  id: string;
  /** The base id when it differs (renumbered). */
  fromId?: string;
  text: string;
  /** Base text, for an edit. */
  was?: string;
  detail?: string;
  /** True when the change makes the proof easier to satisfy, so a reviewer must look at it. */
  weakens: boolean;
}

const WEAKENING = new Set<ChangeKind>(['removed', 'edited', 'level-lowered', 'pre-added', 'verify-dropped', 'renumbered', 'file-removed']);

const norm = (s: string): string => s.replace(/\s+/g, ' ').trim();
/** The level a criterion requires: its own `{E3}`, else the floor the gate is run with (`--min-level`, default E2). */
const levelOf = (c: Criterion, floor: number): number => c.level ?? floor;

/** Compares one issue's proof file at the base with the one at HEAD. `base` undefined means the file is new. */
export function diffProof(base: ProofFile | undefined, head: ProofFile | undefined, issue: string, minLevel: number = DEFAULT_MIN_LEVEL): CriteriaChange[] {
  const out: CriteriaChange[] = [];
  const push = (c: Omit<CriteriaChange, 'weakens' | 'issue'>): void => void out.push({ ...c, issue, weakens: WEAKENING.has(c.kind) });
  if (!base && !head) return out;
  if (!head) {
    for (const c of base!.criteria) push({ kind: 'file-removed', id: c.id, text: c.text, detail: `the proof file for #${issue} was deleted` });
    return out;
  }
  if (!base) {
    for (const c of head.criteria) push({ kind: 'added', id: c.id, text: c.text });
    return out;
  }
  if (base.requireVerify && !head.requireVerify) {
    push({ kind: 'verify-dropped', id: `${issue}`, text: head.title || `#${issue}`, detail: 'the {verify} heading flag was removed' });
  }

  const unmatchedBase = new Set(base.criteria);
  const pairs: Array<[Criterion, Criterion]> = [];
  const unmatchedHead: Criterion[] = [];
  // 1. Same stable id. 2. Same text. 3. Same position (an edit). The rest are removed or added.
  const byStable = new Map(base.criteria.filter((c) => c.stableId).map((c) => [c.stableId!, c]));
  const rest: Criterion[] = [];
  for (const h of head.criteria) {
    const b = h.stableId ? byStable.get(h.stableId) : undefined;
    if (b && unmatchedBase.has(b)) {
      pairs.push([b, h]);
      unmatchedBase.delete(b);
    } else rest.push(h);
  }
  const rest2: Criterion[] = [];
  for (const h of rest) {
    const b = [...unmatchedBase].find((c) => !c.stableId && !h.stableId && norm(c.text) === norm(h.text));
    if (b) {
      pairs.push([b, h]);
      unmatchedBase.delete(b);
    } else rest2.push(h);
  }
  for (const h of rest2) {
    const b = [...unmatchedBase].find((c) => c.index === h.index && !c.stableId && !h.stableId);
    if (b) {
      pairs.push([b, h]);
      unmatchedBase.delete(b);
    } else unmatchedHead.push(h);
  }

  for (const [b, h] of pairs) {
    if (norm(b.text) !== norm(h.text)) push({ kind: 'edited', id: h.id, text: h.text, was: b.text });
    const was = levelOf(b, minLevel);
    const now = levelOf(h, minLevel);
    if (now < was) push({ kind: 'level-lowered', id: h.id, text: h.text, detail: `E${was} to E${now}` });
    else if (now > was) push({ kind: 'level-raised', id: h.id, text: h.text, detail: `E${was} to E${now}` });
    if (h.pre && !b.pre) push({ kind: 'pre-added', id: h.id, text: h.text, detail: 'a test that already passes on the base now counts' });
    if (!h.pre && b.pre) push({ kind: 'pre-removed', id: h.id, text: h.text });
    if (b.id !== h.id) push({ kind: 'renumbered', id: h.id, fromId: b.id, text: h.text, detail: `tests tagged [okproof:${b.id}] now point at a different line` });
  }
  for (const b of unmatchedBase) push({ kind: 'removed', id: b.id, text: b.text });
  for (const h of unmatchedHead) push({ kind: 'added', id: h.id, text: h.text });
  return out;
}

/** Compares every proof file under `dirRel` at `baseSha` with the files now. */
export async function diffCriteria(root: string, dirRel: string, baseSha: string, minLevel: number = DEFAULT_MIN_LEVEL): Promise<CriteriaChange[]> {
  const baseFiles = readBaseProofs(root, dirRel, baseSha);
  const headFiles = await readHeadProofs(resolve(root, dirRel));
  const issues = new Set([...baseFiles.keys(), ...headFiles.keys()]);
  const out: CriteriaChange[] = [];
  for (const issue of [...issues].sort()) out.push(...diffProof(baseFiles.get(issue), headFiles.get(issue), issue, minLevel));
  return out;
}

export function weakening(changes: CriteriaChange[]): CriteriaChange[] {
  return changes.filter((c) => c.weakens);
}

/** One line per change a reviewer must read. */
export function describeChange(c: CriteriaChange): string {
  const t = (s: string): string => (s.length > 90 ? `${s.slice(0, 87)}...` : s);
  switch (c.kind) {
    case 'removed': return `#${c.issue} ${c.id} REMOVED: "${t(c.text)}"`;
    case 'edited': return `#${c.issue} ${c.id} REWORDED: "${t(c.was ?? '')}" -> "${t(c.text)}"`;
    case 'level-lowered': return `#${c.issue} ${c.id} evidence level LOWERED (${c.detail}): "${t(c.text)}"`;
    case 'level-raised': return `#${c.issue} ${c.id} evidence level raised (${c.detail}): "${t(c.text)}"`;
    case 'pre-added': return `#${c.issue} ${c.id} marked pre (${c.detail}): "${t(c.text)}"`;
    case 'pre-removed': return `#${c.issue} ${c.id} no longer marked pre: "${t(c.text)}"`;
    case 'verify-dropped': return `#${c.issue} ${c.detail}`;
    case 'renumbered': return `#${c.issue} ${c.fromId} is now ${c.id} (${c.detail}): "${t(c.text)}". Give the criterion a stable id ({#name}) so it cannot move.`;
    case 'file-removed': return `#${c.issue} ${c.id} REMOVED with its proof file: "${t(c.text)}"`;
    case 'added': return `#${c.issue} ${c.id} added: "${t(c.text)}"`;
  }
}

export const CRITERIA_OVERRIDE_LABEL = 'okproof-criteria-change';

/** Problems for the gate: every weakening change, unless a person has allowed criteria changes. */
export function criteriaProblems(changes: CriteriaChange[]): string[] {
  const bad = weakening(changes);
  if (bad.length === 0) return [];
  return [
    `This change weakens the acceptance criteria (${bad.length}): ${bad.map(describeChange).join(' | ')}. A reviewer must approve it: add the "${CRITERIA_OVERRIDE_LABEL}" label to the pull request, or pass --allow-criteria-change.`,
  ];
}

// ------------------------------------------------------------------ readers

function gitOut(root: string, args: string[]): string | undefined {
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return r.status === 0 ? r.stdout : undefined;
}

/** The commit the criteria are compared against: the merge base with HEAD when there is one, else the ref itself (a shallow clone). */
export function resolveCriteriaBase(root: string, ref: string): string {
  if (ref === '' || ref.startsWith('-') || ref.includes('\0')) throw new Error(`Invalid --base "${ref}".`);
  const sha = gitOut(root, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`])?.trim();
  if (!sha || !/^[0-9a-f]{40,64}$/.test(sha)) throw new Error(`Cannot resolve base ref "${ref}". In CI fetch the base branch first.`);
  const head = gitOut(root, ['rev-parse', 'HEAD'])?.trim() ?? '';
  const mb = head ? gitOut(root, ['merge-base', sha, head])?.trim() : undefined;
  return mb && /^[0-9a-f]{40,64}$/.test(mb) ? mb : sha;
}

function readBaseProofs(root: string, dirRel: string, baseSha: string): Map<string, ProofFile> {
  const out = new Map<string, ProofFile>();
  const prefix = dirRel.split(sep).join('/').replace(/^\.\//, '').replace(/\/$/, '');
  const listing = gitOut(root, ['ls-tree', '-r', '--name-only', baseSha, '--', prefix === '' ? '.' : prefix]);
  if (!listing) return out;
  for (const path of listing.split('\n')) {
    const name = path.slice(path.lastIndexOf('/') + 1);
    if (!path || !name.endsWith('.md') || name.startsWith('ledger-')) continue;
    if (prefix !== '' && path !== `${prefix}/${name}`) continue; // direct children only
    const text = gitOut(root, ['show', `${baseSha}:${path}`]);
    if (text === undefined) continue;
    try {
      const p = parseProof(text);
      out.set(p.issue, p);
    } catch {
      /* a proof file that did not parse at the base has nothing to weaken */
    }
  }
  return out;
}

/** Reads the proof files in a folder. Symlinks, non-regular and oversize files are skipped, each with a line in `notes`. */
export async function readHeadProofs(dir: string, notes: string[] = []): Promise<Map<string, ProofFile>> {
  const out = new Map<string, ProofFile>();
  let names: string[];
  try {
    names = (await readdir(dir)).filter((n) => n.endsWith('.md') && !n.startsWith('ledger-')).sort();
  } catch {
    return out;
  }
  for (const n of names) {
    try {
      const r = await readProofFileSafe(join(dir, n));
      if ('skipped' in r) {
        notes.push(`skipped ${n}: it ${r.skipped}.`);
        continue;
      }
      const p = parseProof(r.text);
      out.set(p.issue, p);
    } catch {
      /* the gate reports an unreadable proof file itself */
    }
  }
  return out;
}

/**
 * Folder relative to the repository root, for git. Both sides go through their real paths: git reports the root in
 * one spelling and the folder may be given in another (on Windows runners, RUNNER~1 against runneradmin), and
 * comparing the two spellings would give a path full of `..` that finds no files.
 */
export function proofDirRelative(root: string, dir: string): string {
  return relative(realOrResolved(root), realOrResolved(dir)).split(sep).join('/');
}
