// Spec adapters for `okproof sync --from <format>`: a spec written in a common format becomes criteria with stable ids,
// as the checkbox lines `okproof sync` already understands (`- [ ] {#id} text`), like `--table` does for a table.
// Each parser is a pure function from text to `{ id, text }[]`; this module registers them and renders the lines.
import { parseEars } from './ears.js';
import { parseOpenSpec } from './openspec.js';
import { parseSpec } from './spec.js';
import { parseSpecKit } from './speckit.js';
import type { SpecCriterion } from './common.js';

export type { SpecCriterion } from './common.js';

interface Adapter {
  parse: (text: string) => SpecCriterion[];
  /** What the format looks like, for the error when nothing is found. */
  expected: string;
}

const ADAPTERS = new Map<string, Adapter>([
  ['ears', { parse: parseEars, expected: 'EARS acceptance criteria (list items such as "1. WHEN <trigger> THEN the system SHALL <response>", under a "Requirement <n>" heading)' }],
  ['openspec', { parse: parseOpenSpec, expected: 'OpenSpec scenarios ("#### Scenario: <name>" blocks with "- **WHEN** ..." and "- **THEN** ..." bullets)' }],
  ['speckit', { parse: parseSpecKit, expected: 'Spec Kit requirements ("- **FR-001**: System MUST ..." lines, or "**Given** ... **When** ... **Then** ..." acceptance scenarios)' }],
  ['spec', { parse: parseSpec, expected: 'list items that contain MUST or SHALL, optionally starting with an id in brackets such as "[LOGIN-2]"' }],
]);

/** The format names `--from` accepts. */
export const SPEC_FORMATS: string[] = [...ADAPTERS.keys()];

const excerpt = (s: string): string => (s.length > 60 ? `${s.slice(0, 57)}...` : s);

/** The criteria of a spec in the given format. Throws a plain message for an unknown format, no criteria, or two criteria with one id. */
export function specCriteria(text: string, format: string): SpecCriterion[] {
  const adapter = ADAPTERS.get(format);
  if (!adapter) throw new Error(`Unknown format "${format}". Use one of: ${SPEC_FORMATS.join(', ')}.`);
  const list = adapter.parse(text);
  if (list.length === 0) throw new Error(`No criteria found. Expected ${adapter.expected}. Fenced code blocks are ignored.`);
  const seen = new Map<string, string>();
  for (const c of list) {
    const first = seen.get(c.id);
    if (first !== undefined) throw new Error(`Two criteria share the id "${c.id}" ("${excerpt(first)}" and "${excerpt(c.text)}"). Each criterion needs its own id; rename one.`);
    seen.set(c.id, c.text);
  }
  return list;
}

/** The criteria as checkbox lines `okproof sync` understands: `- [ ] {#<id>} <text>`. */
export function specCriteriaBody(text: string, format: string): string {
  return specCriteria(text, format).map((c) => `- [ ] {#${c.id}} ${c.text}`).join('\n') + '\n';
}
