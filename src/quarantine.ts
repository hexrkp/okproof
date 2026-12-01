// Flaky-test quarantine. A criterion whose tests pass only on retry has the
// verdict `flaky` (not met, shown apart from `failed`). A team may set a known
// flaky test aside for a while with <proof dir>/quarantine.json:
//
//   [{ "test": "checkout totals [okproof:142.2]", "owner": "payments-team", "expires": "2026-12-31" }]
//
// With `--allow-quarantined` such a test stops counting against the criterion,
// but it never counts FOR it either: a criterion still needs another clean,
// asserting pass. Expired (or unparseable) entries are ignored. Every honoured
// entry is listed in the output with its owner and expiry.
//
// This file decides what the gate may ignore. Protect it with CODEOWNERS the same
// way you protect the proof files, or a pull request can quarantine its own failures.
import { join } from 'node:path';
import type { TestOutcome } from './ledger.js';
import { readProofFileSafe } from './proof.js';

export interface QuarantineEntry {
  test: string;
  owner: string;
  expires: string;
}

export interface QuarantineState {
  active: QuarantineEntry[];
  /** Entries that no longer apply: past their date, or with a date that does not parse. */
  expired: QuarantineEntry[];
  problems: string[];
}

export const QUARANTINE_FILE = 'quarantine.json';
const MAX_ENTRIES = 1000;

/** Epoch ms of an ISO date (YYYY-MM-DD means the end of that day, UTC) or datetime; undefined when it does not parse. */
export function parseExpiry(text: string): number | undefined {
  const dateOnly = text.length === 10 && text[4] === '-' && text[7] === '-';
  const ms = Date.parse(dateOnly ? `${text}T23:59:59.999Z` : text);
  return Number.isNaN(ms) ? undefined : ms;
}

export async function readQuarantine(dir: string, now: Date = new Date()): Promise<QuarantineState> {
  const state: QuarantineState = { active: [], expired: [], problems: [] };
  let raw: string;
  try {
    const r = await readProofFileSafe(join(dir, QUARANTINE_FILE));
    if ('skipped' in r) {
      state.problems.push(`${dir}/${QUARANTINE_FILE} was not read, it ${r.skipped}; no test is quarantined.`);
      return state;
    }
    raw = r.text;
  } catch {
    return state;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    state.problems.push(`${dir}/${QUARANTINE_FILE} is not valid JSON (${(e as Error).message}); no test is quarantined.`);
    return state;
  }
  if (!Array.isArray(parsed)) {
    state.problems.push(`${dir}/${QUARANTINE_FILE} must be a JSON array of {test, owner, expires}; no test is quarantined.`);
    return state;
  }
  if (parsed.length > MAX_ENTRIES) state.problems.push(`${dir}/${QUARANTINE_FILE} has more than ${MAX_ENTRIES} entries; only the first ${MAX_ENTRIES} are read.`);
  parsed.slice(0, MAX_ENTRIES).forEach((item: unknown, i: number) => {
    const e = item as Partial<QuarantineEntry> | null;
    if (!e || typeof e.test !== 'string' || e.test === '' || typeof e.owner !== 'string' || e.owner.trim() === '' || typeof e.expires !== 'string') {
      state.problems.push(`${dir}/${QUARANTINE_FILE} entry ${i + 1} needs a "test", an "owner" and an "expires" date; it is ignored.`);
      return;
    }
    const entry: QuarantineEntry = { test: e.test, owner: e.owner.trim(), expires: e.expires };
    const at = parseExpiry(e.expires);
    // An expiry that does not parse counts as expired: a typo must not quarantine a test forever.
    if (at === undefined || at < now.getTime()) state.expired.push(entry);
    else state.active.push(entry);
  });
  return state;
}

/** Marks flaky outcomes whose title equals an active entry's `test`. Other statuses are never quarantined. Returns new outcomes. */
export function applyQuarantine(outcomes: TestOutcome[], state: QuarantineState): { outcomes: TestOutcome[]; honoured: QuarantineEntry[] } {
  if (state.active.length === 0) return { outcomes, honoured: [] };
  const byTest = new Map(state.active.map((e) => [e.test, e]));
  const used = new Set<QuarantineEntry>();
  const marked = outcomes.map((o) => {
    const e = o.status === 'flaky' ? byTest.get(o.title) : undefined;
    if (!e) return o;
    used.add(e);
    return { ...o, quarantined: { owner: e.owner, expires: e.expires } };
  });
  return { outcomes: marked, honoured: [...used] };
}

/** Output lines: what was honoured, what expired, what is wrong with the file. */
export function quarantineLines(state: QuarantineState, honoured: QuarantineEntry[]): string[] {
  return [
    ...honoured.map((e) => `okproof: quarantined flaky test (non-blocking, owner ${e.owner}, expires ${e.expires}): ${e.test}`),
    ...state.expired.map((e) => `okproof: quarantine entry expired, ignored (owner ${e.owner}, expires ${e.expires}): ${e.test}`),
    ...state.problems.map((p) => `okproof: ${p}`),
  ];
}
