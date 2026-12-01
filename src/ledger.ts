import { claimedCriteria, type ProofFile } from './proof.js';
import { applyRunAssessment, type BuildCheck, type RunAssessment } from './build-identity.js';
import { renderDecision } from './decision.js';
import { DEFAULT_MIN_LEVEL, formatLevel, gradeEvidence, requiredLevel, type Adversarial, type CiContext, type EvidenceLevel } from './evidence.js';

/**
 * met       every claiming test passed and at least one made a real assertion
 * failed    a claiming test failed, was skipped, timed out, ...
 * flaky     the claiming tests passed only after a retry (or were reported flaky): not met, shown apart from failed
 * unproven  claiming tests passed, but none of them asserted anything
 * untested  no test claims it
 * insufficient  the tests would make it met, but its evidence level is below the level it requires
 * partial   no test claims it, in a run that looks incomplete (missing testcases, abort marker, summary mismatch)
 * wrong-build  the results were recorded against a different build than the one expected (--expect-commit)
 */
export type Verdict = 'met' | 'failed' | 'unproven' | 'untested' | 'insufficient' | 'flaky' | 'partial' | 'wrong-build';

export interface TestOutcome {
  title: string;
  /** Runner result status: passed | failed | flaky | timed-out | skipped | ... */
  status: string;
  /** Trace or video path backing the verdict. */
  evidence?: string;
  /** Assertions the test made. Undefined means the runner did not say. */
  assertions?: number;
  /** Set by lint: criterion ids this test claims but shares no key word with. Such a test cannot lift those criteria to E2. */
  unrelatedTo?: string[];
  /** JUnit classname, when the runner gave one. Part of the key that merges result files. */
  /** Set by quarantine: a flaky test an active, unexpired .okproof/quarantine.json entry covers. */
  quarantined?: { owner: string; expires: string };
  classname?: string;
  /** Source file the runner reported for the test (JUnit file attribute, CTRF filePath). */
  file?: string;
  /** Enclosing suite names, outermost first, joined with " > " (JUnit testsuite name, CTRF suite). */
  suite?: string;
}

export interface LedgerEntry {
  id: string;
  text: string;
  verdict: Verdict;
  tests: TestOutcome[];
  /** Titles of passing tests that asserted nothing. */
  weak?: string[];
  /** Evidence level achieved (E0-E4). Absent on ledgers written before evidence levels. */
  level?: EvidenceLevel;
  /** Evidence level the proof line (or --min-level) required when the ledger was built. */
  required?: EvidenceLevel;
  /** gaps[i] is what is missing to reach level + 1 + i. */
  gaps?: string[];
  /** Flaky tests set aside by the quarantine file (--allow-quarantined). They stay in `tests`, but never count as evidence. */
  quarantined?: { title: string; owner: string; expires: string }[];
  /** Why the verdict is partial or wrong-build, in plain words. */
  reason?: string;
}

export interface Ledger {
  issue: string;
  title: string;
  entries: LedgerEntry[];
  /** True only when every criterion is met. Untested and unproven never count as a pass. */
  proven: boolean;
  /** sha256 of the results file okproof ingest read. Absent on ledgers not written by ingest. */
  results_sha256?: string;
  /** sha256 of the proof file text the ledger was built from. */
  proof_sha256?: string;
  /** Every results file read, with its sha256. Absent on ledgers written before multi-file ingest. */
  results?: { path: string; sha256: string }[];
  /**
   * Which run wrote the ledger. `commit`, `run_id` and `at` are written by every build; `id` (run id with attempt), `sha` and
   * `timestamp` carry the same facts under the names the multi-file ingest used. Readers accept either set.
   */
  run?: { commit?: string; run_id?: string; at?: string; id?: string; sha?: string; timestamp?: string };
  /** Build identity check, present only when an expectation was given. */
  build?: BuildCheck;
  /** Why the run looks incomplete, present only when it does. */
  incomplete?: string[];
}

export interface LedgerOptions {
  /** Treat a test whose assertion count is unknown as weak. Default false. */
  strictAssertions?: boolean;
  /** Level required of a criterion whose proof line names none. Default E2. */
  minLevel?: EvidenceLevel;
  /** Adversarial evidence per criterion id (see readAdversarial). */
  adversarial?: Map<string, Adversarial>;
  /** Where the results came from; both parts must hold for E4. */
  ci?: CiContext;
  /** Build identity and completeness of the run (see build-identity.ts). */
  run?: RunAssessment;
}

/** A test is weak when it is known to assert nothing (or, in strict mode, when that is not known). */
export function isWeak(outcome: TestOutcome, strict = false): boolean {
  return outcome.assertions === 0 || (strict && outcome.assertions === undefined);
}

export function buildLedger(proof: ProofFile, outcomes: TestOutcome[], options: LedgerOptions = {}): Ledger {
  const strict = options.strictAssertions === true;
  // Index outcomes by claimed id once (linear), instead of re-parsing every title for every criterion.
  const byId = new Map<string, TestOutcome[]>();
  for (const o of outcomes) {
    for (const id of new Set(claimedCriteria(o.title))) {
      const list = byId.get(id);
      if (list) list.push(o);
      else byId.set(id, [o]);
    }
  }
  const built = proof.criteria.map<LedgerEntry>((c) => {
    const all = byId.get(c.id) ?? [];
    // A quarantined flaky test is set aside: it never counts as evidence, so it can never be a criterion's only proof.
    const setAside = all.filter((t) => t.status === 'flaky' && t.quarantined !== undefined);
    const tests = setAside.length > 0 ? all.filter((t) => !(t.status === 'flaky' && t.quarantined !== undefined)) : all;
    let verdict: Verdict = 'untested';
    const weak = tests.filter((t) => t.status === 'passed' && isWeak(t, strict)).map((t) => t.title);
    if (tests.length === 0 && all.length > 0) verdict = 'flaky';
    else if (tests.length > 0) {
      // A flaky pass is not proof: every claiming test must pass cleanly. Flaky alone is its own verdict; anything else not passed is failed.
      if (!tests.every((t) => t.status === 'passed')) verdict = tests.every((t) => t.status === 'passed' || t.status === 'flaky') ? 'flaky' : 'failed';
      // Silence is not proof: a pass that asserted nothing proves nothing.
      else if (weak.length === tests.length) verdict = 'unproven';
      else verdict = 'met';
    }
    // A test the report ends inside may have been killed mid-run: its pass is not evidence.
    const cut = tests.filter((t) => options.run?.partial?.interrupted?.includes(t.title));
    const grade = gradeEvidence({ id: c.id, base: (verdict === 'flaky' ? 'failed' : verdict) as 'met' | 'failed' | 'unproven' | 'untested', tests, weak, adversarial: options.adversarial?.get(c.id), ci: options.ci });
    const required = requiredLevel(c, options.minLevel ?? DEFAULT_MIN_LEVEL);
    // Met needs the evidence the criterion asks for, on top of the test rules.
    if (verdict === 'met' && grade.level < required) verdict = 'insufficient';
    const interrupted = cut.length > 0 && (verdict === 'met' || verdict === 'insufficient' || verdict === 'unproven');
    if (interrupted) verdict = 'partial';
    const entry: LedgerEntry = { id: c.id, text: c.text, verdict, tests: all, level: grade.level, required };
    if (setAside.length > 0) entry.quarantined = setAside.map((t) => ({ title: t.title, owner: t.quarantined!.owner, expires: t.quarantined!.expires }));
    if (interrupted) entry.reason = `the report ends inside the test ${JSON.stringify(cut[0]!.title)}, so its pass cannot be trusted: the run was cut off`;
    if (grade.gaps.length > 0) entry.gaps = grade.gaps;
    if (weak.length > 0) entry.weak = weak;
    return entry;
  });
  const entries = applyRunAssessment(built, options.run);
  return {
    issue: proof.issue,
    title: proof.title,
    entries,
    proven: entries.every((e) => e.verdict === 'met'),
    ...(options.run?.build ? { build: options.run.build } : {}),
    ...(options.run?.partial ? { incomplete: options.run.partial.reasons } : {}),
  };
}

const MARK: Record<Verdict, string> = { met: 'met', failed: 'FAILED', unproven: 'UNPROVEN (no assertions)', untested: 'untested', insufficient: 'INSUFFICIENT EVIDENCE', flaky: 'FLAKY (passed only on retry)', partial: 'PARTIAL (run looks incomplete)', 'wrong-build': 'WRONG BUILD' };

/** Human label for a verdict, shared by the markdown ledger and other renderers. */
export function verdictLabel(verdict: Verdict): string {
  return MARK[verdict] ?? String(verdict);
}

/**
 * Makes untrusted text (criterion text, test titles, evidence) safe inside one markdown table cell of a
 * comment the bot authors: line breaks and tabs become spaces, other control characters are dropped,
 * and anything that could start HTML, a mention, code, a link or an image, or a new column is escaped.
 * Backslashes go first so the escape added for a pipe is not undone by a backslash already there
 * (CodeQL js/incomplete-sanitization).
 */
export function safeCell(s: string): string {
  let out = '';
  const chars = [...String(s)];
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i] as string;
    const c = ch.codePointAt(0) as number;
    if (c === 10 || c === 13 || c === 9 || c === 0x2028 || c === 0x2029 || c === 0x85) out += ' ';
    else if (c < 32 || (c >= 127 && c <= 159)) continue;
    else if (ch === '\\') out += '\\\\';
    else if (ch === '|') out += '\\|';
    else if (ch === '&') out += '&amp;';
    else if (ch === '<') out += '&lt;';
    else if (ch === '>') out += '&gt;';
    else if (ch === '@') out += '&#64;';
    else if (ch === '`') out += '&#96;';
    // A link needs "](" and an image needs "![": break only those, so a plain tag such as [okproof:7.1] stays readable.
    else if (ch === '[' && chars[i - 1] === '!') out += '&#91;';
    else if (ch === ']' && chars[i + 1] === '(') out += '&#93;';
    else out += ch;
  }
  return out;
}

export interface RenderLedgerOptions {
  /** Evidence cells link to this URL (the CI run). Must already be a validated https URL. */
  evidenceUrl?: string;
}

export function renderLedgerMarkdown(ledger: Ledger, options: RenderLedgerOptions = {}): string {
  const met = ledger.entries.filter((e) => e.verdict === 'met').length;
  const lines = [
    `### okproof · #${safeCell(String(ledger.issue))} ${safeCell(ledger.title)}`,
    '',
    ...renderDecision(ledger),
    `${ledger.proven ? 'Proven' : 'Not proven'}: ${met} of ${ledger.entries.length} criteria met.`,
    '',
    '| Criterion | Verdict | Level | Evidence |',
    '| --- | --- | --- | --- |',
    ...ledger.entries.map((e) => {
      let evidence = e.tests.map((t) => t.evidence).filter(Boolean).join(', ') || '—';
      if (e.verdict === 'unproven') {
        evidence = `weak tests, add a real assertion: ${(e.weak ?? e.tests.map((t) => t.title)).join(', ')}`;
      }
      if ((e.verdict === 'partial' || e.verdict === 'wrong-build') && e.reason) evidence = e.reason;
      if (e.verdict === 'insufficient' && e.gaps?.[0]) evidence = `needs E${e.required}: ${e.gaps.slice(0, Math.max(1, (e.required ?? 0) - (e.level ?? 0))).join('; then ')}`;
      if (e.verdict === 'flaky') evidence = `passed only on retry: ${e.tests.filter((t) => t.status === 'flaky').map((t) => t.title).join(', ')}`;
      if (options.evidenceUrl && evidence !== '—') evidence = `[${safeCell(evidence)}](${options.evidenceUrl})`;
      else evidence = safeCell(evidence);
      const level = e.level === undefined || e.required === undefined ? '—' : formatLevel(e.level, e.required);
      return `| ${safeCell(`${e.id} ${e.text}`)} | ${MARK[e.verdict]} | ${level} | ${evidence} |`;
    }),
    '',
    'Levels: E0 claimed · E1 a tagged test passed · E2 solid test · E3 survived adversarial verification · E4 proven in CI.',
  ];
  return lines.join('\n') + '\n';
}
