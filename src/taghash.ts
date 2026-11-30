// Optional text hash on a criterion tag: [okproof:142.3#a1b2].
//
// The four hex digits are the start of the sha256 of the criterion text
// (whitespace collapsed, lower-cased). When the proof file's criterion is edited,
// a tag that carries the old hash no longer matches, and the gate and lint say
// "criterion text changed since this test was tagged", so the test is re-read
// instead of silently vouching for words it never saw. Tags without a hash
// behave exactly as before. Linear: one split, one digest.
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { parseProof, type ProofFile } from './proof.js';
import type { Ledger } from './ledger.js';

/** The same tag shape as proof.ts, with the optional hash captured. */
const TAG = /\[okproof:([\w-]+\.[a-z0-9-]+)(?:#([0-9a-f]{4}))?\]/g;

export interface TagRef {
  id: string;
  /** Present only on a hashed tag. */
  hash?: string;
}

/** Tags a test title carries, with their hash when they have one. */
export function claimedTags(title: string): TagRef[] {
  return [...title.matchAll(TAG)].map((m) => (m[2] ? { id: m[1]!, hash: m[2] } : { id: m[1]! }));
}

/** First 4 hex of sha256 of the whitespace-normalised, lower-cased criterion text. */
export function criterionTextHash(text: string): string {
  const norm = text.split(/\s+/).filter((t) => t !== '').join(' ').toLowerCase();
  return createHash('sha256').update(norm).digest('hex').slice(0, 4);
}

export function formatTag(id: string, text: string): string {
  return `[okproof:${id}#${criterionTextHash(text)}]`;
}

export function staleTagMessage(id: string, title: string, had: string, now: string): string {
  return `criterion ${id} text changed since this test was tagged: "${title.trim()}" carries #${had}, the criterion is now #${now}. Re-read the criterion, confirm the test still proves it, then update the tag (okproof tag-hash ${id}).`;
}

/** Gate problems: tagged tests in the ledger whose hash no longer matches their criterion. */
export function staleTagProblems(proof: ProofFile, ledger: Ledger): string[] {
  const out: string[] = [];
  const entries = Array.isArray(ledger.entries) ? ledger.entries : [];
  for (const c of proof.criteria) {
    const now = criterionTextHash(c.text);
    const e = entries.find((x) => x.id === c.id);
    for (const t of Array.isArray(e?.tests) ? e!.tests : []) {
      for (const tag of claimedTags(String(t.title))) {
        if (tag.id === c.id && tag.hash !== undefined && tag.hash !== now) out.push(`#${proof.issue} ${staleTagMessage(c.id, String(t.title), tag.hash, now)}`);
      }
    }
  }
  return out;
}

export interface StaleTag {
  file: string;
  line: number;
  id: string;
  had: string;
  now: string;
}

/** Lint: tags in source files (already scanned) whose hash no longer matches the criterion text. */
export function staleSourceTags(pending: { file: string; tags: { id: string; hash?: string; line: number }[] }[], textOf: Map<string, string>): StaleTag[] {
  const out: StaleTag[] = [];
  for (const p of pending) {
    for (const t of p.tags) {
      const text = textOf.get(t.id);
      if (t.hash === undefined || text === undefined) continue;
      const now = criterionTextHash(text);
      if (t.hash !== now) out.push({ file: p.file, line: t.line, id: t.id, had: t.hash, now });
    }
  }
  return out;
}

/** `okproof tag-hash <id> [dir]`: prints the hash and the ready-to-paste tag. Returns the exit code. */
export async function runTagHash(list: string[]): Promise<number> {
  const id = list[0];
  if (id === undefined || id.startsWith('--')) {
    console.error('Usage: okproof tag-hash <criterion id, for example 142.3> [dir]');
    return 2;
  }
  const dir = list[1] ?? '.okproof';
  let names: string[];
  try {
    names = (await readdir(dir)).filter((n) => n.endsWith('.md') && !n.startsWith('ledger-')).sort();
  } catch {
    console.error(`No proof folder at ${dir}.`);
    return 2;
  }
  for (const n of names) {
    let proof: ProofFile;
    try {
      proof = parseProof(await readFile(join(dir, n), 'utf8'));
    } catch {
      continue;
    }
    const c = proof.criteria.find((x) => x.id === id);
    if (c) {
      console.log(`${criterionTextHash(c.text)}  ${formatTag(c.id, c.text)}`);
      return 0;
    }
  }
  console.error(`No criterion ${id} in ${dir}.`);
  return 1;
}
