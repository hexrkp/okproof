// What the gate objects to in .okproof/mutate-<issue>.json (written by
// `okproof revert-check --mutate`). Read-only: no git, no processes.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ProofFile } from './proof.js';
import { criteriaHash } from './verify/ledger.js';

export interface MutateFinding {
  id?: string;
  message: string;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export async function mutateFindings(dir: string, proof: ProofFile, allowSurvivors = false): Promise<MutateFinding[]> {
  const name = `mutate-${proof.issue}.json`;
  let value: unknown;
  try {
    value = JSON.parse(await readFile(join(dir, name), 'utf8'));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
    return [{ message: `#${proof.issue}: ${name} is not valid JSON. Delete it or re-run okproof revert-check --mutate.` }];
  }
  if (!isRecord(value)) return [];
  if (value.criteriaHash !== criteriaHash(proof)) {
    return [{ message: `#${proof.issue}: mutation results are stale (${name} was written for different criteria). Re-run okproof revert-check --mutate or delete the file.` }];
  }
  const out: MutateFinding[] = [];
  const text = new Map(proof.criteria.map((c) => [c.id, c.text]));
  for (const c of Array.isArray(value.criteria) ? value.criteria : []) {
    if (!isRecord(c) || typeof c.id !== 'string' || c.status !== 'weakly-covered') continue;
    const label = text.get(c.id);
    if (label === undefined || c.allowed === true || allowSurvivors) continue;
    const n = typeof c.survived === 'number' ? c.survived : 0;
    out.push({
      id: c.id,
      message: `#${proof.issue} criterion ${c.id} is WEAKLY COVERED: ${n} mutant${n === 1 ? '' : 's'} of the code it depends on left its tests green, so they do not pin that behaviour down. Strengthen the assertions, or pass --allow-survivors if that is expected. ${label}`,
    });
  }
  return out;
}
