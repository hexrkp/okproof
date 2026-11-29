// Dangling tags seen from a test run: tests that claim a criterion no proof file
// lists (a typo, a deleted criterion, a tag copied from another issue). `okproof
// lint` finds them in source; this finds them in the results ingest and gate read.
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { claimedCriteria, parseProof } from './proof.js';
import type { TestOutcome } from './ledger.js';

/** Every criterion id in every proof file of every folder. Unreadable proof files are skipped (okproof check reports them). */
export async function knownCriterionIds(dirs: string[]): Promise<Set<string>> {
  const known = new Set<string>();
  for (const dir of dirs) {
    let names: string[];
    try {
      names = await readdir(dir);
    } catch {
      continue;
    }
    for (const n of names.filter((x) => x.endsWith('.md') && !x.startsWith('ledger-'))) {
      try {
        for (const c of parseProof(await readFile(join(dir, n), 'utf8')).criteria) known.add(c.id);
      } catch {
        /* reported elsewhere */
      }
    }
  }
  return known;
}

export interface DanglingTag {
  id: string;
  /** Titles of the tests that claim it (at most 5). */
  tests: string[];
}

export function danglingTags(outcomes: TestOutcome[], known: Set<string>): DanglingTag[] {
  const found = new Map<string, string[]>();
  for (const o of outcomes) {
    for (const id of new Set(claimedCriteria(o.title))) {
      if (known.has(id)) continue;
      const list = found.get(id) ?? [];
      if (list.length < 5) list.push(o.title);
      found.set(id, list);
    }
  }
  return [...found].map(([id, tests]) => ({ id, tests })).sort((a, b) => (a.id < b.id ? -1 : 1));
}

/** One warning line per dangling tag. Warnings only: a stray tag never fails the gate by itself. */
export function danglingWarnings(tags: DanglingTag[]): string[] {
  return tags.map((t) => `warning: a test claims criterion ${t.id}, which no proof file lists (typo, or a deleted criterion?): ${t.tests[0]}${t.tests.length > 1 ? ` (+${t.tests.length - 1} more)` : ''}`);
}
