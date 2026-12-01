// okproof init: one-step adoption. Scaffolds .okproof/, and optionally a CI workflow and
// the files that teach coding agents the okproof loop. Never overwrites existing files.
import { mkdir, readFile, lstat } from 'node:fs/promises';
import { assertNoSymlinkDirs, assertWritableLeaf, safeWriteFile } from './safe-write.js';
import { readRegularFileCapped } from './proof.js';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { okproofActionRef, packageVersion, pinnedNpx, type ActionRef } from './release-info.js';

export const AGENT_MARKER = '<!-- okproof -->';

/**
 * The section appended to AGENTS.md / CLAUDE.md. Also shown in the README. It names this exact
 * version (npx okproof@x.y.z), so an agent never runs whatever the registry serves that day.
 */
export function agentSnippet(version: string = packageVersion()): string {
  const npx = pinnedNpx(version);
  return `${AGENT_MARKER}
## okproof: definition of done

This repo checks work against acceptance criteria in \`.okproof/<issue>.md\`.

1. Read \`.okproof/<issue>.md\` before you start. Each criterion has an id such as \`142.1\`.
2. Tag every test that covers a criterion with \`[okproof:<id>]\` in its title, for example
   \`test('member can upgrade [okproof:142.1]', ...)\`.
3. Run the tests, then \`${npx} ingest <results>\` (JUnit XML or CTRF JSON) and
   \`${npx} gate\` (or call the MCP tool \`okproof_status\`). Keep working until it says proven.
4. Never edit or remove existing criteria without telling the user exactly what you changed and why.
5. Add a real assertion to every tagged test. Untested, flaky and assertion-less tests never count.
`;
}

export const AGENT_SNIPPET = agentSnippet();

export const RUNNERS = ['playwright', 'junit', 'ctrf', 'vitest', 'jest', 'pytest'] as const;
export type Runner = (typeof RUNNERS)[number];

export interface InitOptions {
  cwd: string;
  issue?: string;
  title?: string;
  runner?: Runner;
  agents?: boolean;
  workflow?: boolean;
  /** Write Claude Code hooks (.claude/settings.json and .claude/hooks/*.mjs). */
  hooks?: boolean;
  /** Apply changes to an existing .claude/settings.json (init never prompts; without this it only shows them). */
  yes?: boolean;
}

export interface InitResult {
  created: string[];
  updated: string[];
  skipped: string[];
  lines: string[];
}

const HOOKS_DOC = 'https://github.com/okproof/okproof/blob/main/docs/agent-hooks.md';
export const HOOK_SETTINGS = '.claude/settings.json';
export const HOOK_STOP_SCRIPT = '.claude/hooks/okproof-stop.mjs';
export const HOOK_PROTECT_SCRIPT = '.claude/hooks/okproof-protect.mjs';


// Pins copied from this repo's own workflows (see .github/workflows/ci.yml).
const CHECKOUT = 'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1';
const SETUP_NODE = 'actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0';

/** True when something (a file, or a symbolic link even if dangling) is at `path`. */
async function exists(path: string): Promise<boolean> {
  try {
    await lstat(path);
    return true;
  } catch {
    return false;
  }
}

class Tracker {
  created: string[] = [];
  updated: string[] = [];
  skipped: string[] = [];
  constructor(private cwd: string) {}
  /** Write a new file; skip when it exists. */
  async create(rel: string, content: string, why = 'already exists'): Promise<boolean> {
    const abs = join(this.cwd, rel);
    await assertNoSymlinkDirs(this.cwd, abs);
    await assertWritableLeaf(abs); // a planted symbolic link is an error, not "already exists"
    if (await exists(abs)) {
      this.skipped.push(`${rel} (${why})`);
      return false;
    }
    await mkdir(dirname(abs), { recursive: true });
    await assertNoSymlinkDirs(this.cwd, abs);
    await safeWriteFile(abs, content, { root: this.cwd, exclusive: true });
    this.created.push(rel);
    return true;
  }
}

/** A title as one heading line: control characters (CR, LF, NUL, DEL, NEL, LS, PS) become spaces, ends trimmed. */
function oneLine(text: string | undefined): string {
  if (text === undefined) return '';
  let out = '';
  for (const ch of text) {
    const c = ch.codePointAt(0)!;
    out += c < 0x20 || (c >= 0x7f && c <= 0x9f) || c === 0x2028 || c === 0x2029 ? ' ' : ch;
  }
  return out.trim();
}

export function exampleProof(issue?: string, title?: string): { name: string; content: string } {
  if (issue !== undefined) {
    const t = oneLine(title) || `Issue #${issue}`;
    return {
      name: `${issue}.md`,
      content: `## #${issue} ${t} {placeholder}\n- [ ] Replace this with the first acceptance criterion (or run: npx okproof sync --issue ${issue})\n`,
    };
  }
  return {
    name: '1.md',
    content:
      '## #1 Example: replace with your own acceptance criteria {placeholder}\n' +
      '- [ ] A user can do the first thing the issue asks for\n' +
      '- [ ] The second thing the issue asks for works and is visible in the UI\n',
  };
}

/**
 * How a test claims a criterion, written the way this runner puts it in its report.
 * `snippet` is copy-paste source; `reportedName` is the test name the runner writes
 * into JUnit/CTRF (what okproof matches the tag against).
 */
export function tagExample(runner: Runner, id: string): { snippet: string; reportedName: string } {
  const tag = `[okproof:${id}]`;
  switch (runner) {
    case 'pytest':
      return {
        snippet: `@pytest.mark.parametrize("claim", ["${tag}"])
def test_does_the_thing(claim):
    assert ...`,
        reportedName: `test_does_the_thing[${tag}]`,
      };
    case 'vitest':
    case 'jest':
      return { snippet: `it('does the thing ${tag}', () => { expect(...).toBe(...); });`, reportedName: `does the thing ${tag}` };
    case 'junit':
      return { snippet: `The testcase name in your JUnit XML must contain ${tag}, for example a test named "does the thing ${tag}".`, reportedName: `does the thing ${tag}` };
    case 'ctrf':
      return { snippet: `test('does the thing ${tag}', () => { expect(...).toBe(...); });  // the CTRF "name" field carries the tag`, reportedName: `does the thing ${tag}` };
    default:
      return { snippet: `test('does the thing ${tag}', async ({ page }) => { await expect(page).toHaveURL(...); });`, reportedName: `does the thing ${tag}` };
  }
}

export function workflowFor(runner: Runner, ref: ActionRef = okproofActionRef()): string {
  let setup: string;
  let results: string;
  switch (runner) {
    case 'playwright':
      results = 'junit.xml';
      setup = `      - run: npm ci
      # Playwright's JUnit reporter does not mark retried-then-passed tests as flaky.
      # For flaky detection add the okproof reporter too: reporter: [['junit'], ['okproof/playwright']]
      - run: npx playwright install --with-deps chromium
      - name: Run tests (JUnit)
        run: npx playwright test --reporter=junit
        env:
          PLAYWRIGHT_JUNIT_OUTPUT_NAME: junit.xml`;
      break;
    case 'vitest':
      results = 'junit.xml';
      setup = `      - run: npm ci
      - name: Run tests (JUnit)
        run: npx vitest run --reporter=junit --outputFile=junit.xml`;
      break;
    case 'jest':
      results = 'junit.xml';
      setup = `      # Needs the jest-junit package: npm i -D jest-junit
      - run: npm ci
      - name: Run tests (JUnit)
        run: npx jest --ci --reporters=default --reporters=jest-junit
        env:
          JEST_JUNIT_OUTPUT_DIR: .
          JEST_JUNIT_OUTPUT_NAME: junit.xml`;
      break;
    case 'pytest':
      results = 'junit.xml';
      setup = `      # Set up Python and install your dependencies here (for example actions/setup-python).
      - name: Run tests (JUnit)
        run: python -m pytest --junitxml=junit.xml`;
      break;
    case 'ctrf':
      results = 'ctrf-report.json';
      setup = `      - run: npm ci
      # Run your tests with a CTRF reporter so they write ctrf-report.json.
      - name: Run tests (CTRF)
        run: npm test`;
      break;
    default:
      results = 'junit.xml';
      setup = `      - run: npm ci
      # Replace with your test command. It must write JUnit XML to junit.xml.
      - name: Run tests (JUnit)
        run: npm test`;
  }
  return `name: okproof
on:
  pull_request:
    types: [opened, synchronize, reopened, labeled, unlabeled]

permissions:
  contents: read

jobs:
  prove:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      pull-requests: write # lets okproof post and update its one PR comment
      checks: write # lets okproof publish its check run
    steps:
      - uses: ${CHECKOUT}
        with:
          persist-credentials: false
      - uses: ${SETUP_NODE}
        with:
          node-version: 22
${setup}
${ref.comments.map((c) => `      ${c}\n`).join('')}      - id: okproof
        if: \${{ !cancelled() }}
        uses: ${ref.uses}
        with:
          results: ${results}
`;
}

async function appendSection(t: Tracker, cwd: string, rel: string): Promise<void> {
  const abs = join(cwd, rel);
  await assertNoSymlinkDirs(cwd, abs);
  await assertWritableLeaf(abs);
  if (!(await exists(abs))) {
    await safeWriteFile(abs, AGENT_SNIPPET, { root: cwd });
    t.created.push(rel);
    return;
  }
  const current = await readFile(abs, 'utf8');
  if (current.includes(AGENT_MARKER)) {
    t.skipped.push(`${rel} (okproof section already present)`);
    return;
  }
  const sep = current.length === 0 || current.endsWith('\n\n') ? '' : current.endsWith('\n') ? '\n' : '\n\n';
  await safeWriteFile(abs, current + sep + AGENT_SNIPPET, { root: cwd });
  t.updated.push(`${rel} (okproof section appended)`);
}

async function mergeMcp(t: Tracker, cwd: string): Promise<void> {
  const rel = '.mcp.json';
  const abs = join(cwd, rel);
  // An exact version: the agent starts this server on every session, so it must not float.
  const server = { command: 'npx', args: ['-y', `okproof@${packageVersion()}`, 'mcp'] };
  await assertNoSymlinkDirs(cwd, abs);
  await assertWritableLeaf(abs);
  if (!(await exists(abs))) {
    await safeWriteFile(abs, JSON.stringify({ mcpServers: { okproof: server } }, null, 2) + '\n', { root: cwd });
    t.created.push(rel);
    return;
  }
  let json: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(await readFile(abs, 'utf8'));
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object');
    json = parsed as Record<string, unknown>;
  } catch {
    t.skipped.push(`${rel} (not valid JSON; left untouched, add the okproof server by hand)`);
    return;
  }
  const servers = json.mcpServers;
  if (servers !== undefined && (servers === null || typeof servers !== 'object' || Array.isArray(servers))) {
    t.skipped.push(`${rel} (mcpServers is not an object; left untouched)`);
    return;
  }
  const map = (servers ?? {}) as Record<string, unknown>;
  if ('okproof' in map) {
    t.skipped.push(`${rel} (okproof server already configured)`);
    return;
  }
  json.mcpServers = { ...map, okproof: server };
  await safeWriteFile(abs, JSON.stringify(json, null, 2) + '\n', { root: cwd });
  t.updated.push(`${rel} (okproof server added)`);
}


type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => v !== null && typeof v === 'object' && !Array.isArray(v);

interface HookPlan {
  settingsExists: boolean;
  json: Obj;
  /** One line per entry that will be added. Empty: the settings already hold both hooks. */
  additions: string[];
  /** Hook scripts that already exist with content other than okproof's. Kept as they are, and no settings entry is added for them. */
  foreign: string[];
}

/** The text of a bundled hook script, with the release version filled in. */
async function bundledHook(name: string): Promise<string> {
  const text = await readFile(fileURLToPath(new URL(`../../skills/okproof/hooks/${name}`, import.meta.url)), 'utf8');
  return text.replace('__OKPROOF_VERSION__', packageVersion());
}

/** Drops the pinned okproof version (`const PACKAGE = 'okproof@x.y.z'`) so a script from an older okproof release still counts as okproof's own. */
function withoutVersionPin(text: string): string {
  const marker = "const PACKAGE = 'okproof@";
  const at = text.indexOf(marker);
  if (at === -1) return text;
  const from = at + marker.length;
  const to = text.indexOf("'", from);
  return to === -1 ? text : text.slice(0, from) + text.slice(to);
}

/** True when a hook script exists, is a regular file, and is not okproof's (this or an older release). */
async function isForeignHook(cwd: string, script: string, bundled: string): Promise<boolean> {
  const abs = join(cwd, script);
  try {
    const read = await readRegularFileCapped(abs, 1024 * 1024);
    if ('skipped' in read) return false; // a link, folder or oversize file: the write step reports it
    const norm = (text: string): string => withoutVersionPin(text.replaceAll(String.fromCharCode(13), ''));
    return norm(read.text) !== norm(bundled);
  } catch {
    return false;
  }
}

/** The settings entries okproof adds. The command names the script; $CLAUDE_PROJECT_DIR is set by Claude Code. */
function hookEntries(): { event: 'Stop' | 'PreToolUse'; script: string; group: Obj }[] {
  const cmd = (script: string): string => `node "$CLAUDE_PROJECT_DIR/${script}"`;
  return [
    { event: 'Stop', script: HOOK_STOP_SCRIPT, group: { hooks: [{ type: 'command', command: cmd(HOOK_STOP_SCRIPT), timeout: 120 }] } },
    { event: 'PreToolUse', script: HOOK_PROTECT_SCRIPT, group: { matcher: 'Edit|Write|MultiEdit', hooks: [{ type: 'command', command: cmd(HOOK_PROTECT_SCRIPT) }] } },
  ];
}

/** True when a hook group already runs this exact command. Matching the exact command keeps a second run a no-op, and a different command that merely mentions the script path is not mistaken for ours. */
function runsCommand(groups: unknown[], command: string): boolean {
  return groups.some((g) => isObj(g) && Array.isArray(g.hooks) && g.hooks.some((h) => isObj(h) && typeof h.command === 'string' && h.command === command));
}

/** Reads the settings and works out what to add, without writing. Throws (changing nothing) when the file cannot be merged safely. */
async function planHooks(cwd: string): Promise<HookPlan> {
  const abs = join(cwd, HOOK_SETTINGS);
  const settingsExists = await exists(abs);
  let json: Obj = {};
  if (settingsExists) {
    let parsed: unknown;
    try {
      parsed = JSON.parse((await readFile(abs, 'utf8')).replace(/^\uFEFF/, ''));
    } catch {
      throw new Error(`${HOOK_SETTINGS} is not valid JSON (comments and trailing commas are not allowed there either), so okproof left it and wrote nothing. Fix the file, or add the hooks by hand: see https://github.com/okproof/okproof/blob/main/docs/agent-hooks.md.`);
    }
    if (!isObj(parsed)) throw new Error(`${HOOK_SETTINGS} is not a JSON object, so okproof left it and wrote nothing.`);
    json = parsed;
  }
  if (json.hooks !== undefined && !isObj(json.hooks)) throw new Error(`"hooks" in ${HOOK_SETTINGS} is not an object, so okproof left the file alone and wrote nothing. Add the hooks by hand: see https://github.com/okproof/okproof/blob/main/docs/agent-hooks.md.`);
  const hooks = (json.hooks ?? {}) as Obj;
  const additions: string[] = [];
  const foreign: string[] = [];
  const next: Obj = { ...hooks };
  for (const { event, script, group } of hookEntries()) {
    const current = hooks[event];
    if (current !== undefined && !Array.isArray(current)) throw new Error(`"hooks.${event}" in ${HOOK_SETTINGS} is not a list, so okproof left the file alone and wrote nothing. Add the hooks by hand: see https://github.com/okproof/okproof/blob/main/docs/agent-hooks.md.`);
    if (await isForeignHook(cwd, script, await bundledHook(script.slice(script.lastIndexOf('/') + 1)))) {
      foreign.push(script);
      continue;
    }
    if (current !== undefined && runsCommand(current, (group.hooks as Obj[])[0]!.command as string)) continue;
    next[event] = [...(current ?? []), group];
    const matcher = typeof group.matcher === 'string' ? ` (matcher ${group.matcher})` : '';
    additions.push(`hooks.${event}${matcher}: ${(group.hooks as Obj[])[0]!.command as string}`);
  }
  return { settingsExists, json: additions.length > 0 ? { ...json, hooks: next } : json, additions, foreign };
}

async function applyHooks(t: Tracker, cwd: string, plan: HookPlan, yes: boolean): Promise<void> {
  for (const script of plan.foreign) {
    t.skipped.push(`${script} (exists with different content than okproof's script; kept as it is and no settings entry was added for it. Review it, or delete it and re-run to install okproof's)`);
  }
  if (plan.additions.length === 0) {
    if (plan.foreign.length === 0) t.skipped.push(`${HOOK_SETTINGS} (okproof hooks already present)`);
  } else if (plan.settingsExists && !yes) {
    // Never change a settings file the user already has without being asked.
    t.skipped.push(`${HOOK_SETTINGS} (exists; not changed. Would add: ${plan.additions.join(' | ')}. Re-run with --yes to apply)`);
    return;
  } else {
    const abs = join(cwd, HOOK_SETTINGS);
    await assertNoSymlinkDirs(cwd, abs);
    await mkdir(dirname(abs), { recursive: true });
    await safeWriteFile(abs, JSON.stringify(plan.json, null, 2) + '\n', { root: cwd });
    if (plan.settingsExists) t.updated.push(`${HOOK_SETTINGS} (added ${plan.additions.join(' | ')})`);
    else t.created.push(`${HOOK_SETTINGS} (${plan.additions.join(' | ')})`);
  }
  if (!plan.foreign.includes(HOOK_STOP_SCRIPT)) await t.create(HOOK_STOP_SCRIPT, await bundledHook('okproof-stop.mjs'));
  if (!plan.foreign.includes(HOOK_PROTECT_SCRIPT)) await t.create(HOOK_PROTECT_SCRIPT, await bundledHook('okproof-protect.mjs'));
}

export async function runInit(opts: InitOptions): Promise<InitResult> {
  const { cwd } = opts;
  const runner = opts.runner ?? 'playwright';
  if (!RUNNERS.includes(runner)) throw new Error(`Unknown --runner "${runner}". Use one of: ${RUNNERS.join(', ')}.`);
  if (opts.issue !== undefined && !/^[\w-]+$/.test(opts.issue)) throw new Error('--issue must be an issue number (letters, digits, - and _ only).');
  const t = new Tracker(cwd);
  // Read the hook settings first: an unusable file must stop init before anything is written.
  const hookPlan = opts.hooks ? await planHooks(cwd) : undefined;

  const proof = exampleProof(opts.issue, opts.title);
  await t.create(`.okproof/${proof.name}`, proof.content);

  if (opts.workflow) await t.create('.github/workflows/okproof.yml', workflowFor(runner));

  if (opts.agents) {
    await appendSection(t, cwd, 'AGENTS.md');
    await appendSection(t, cwd, 'CLAUDE.md');
    const skill = await readFile(fileURLToPath(new URL('../../skills/okproof/SKILL.md', import.meta.url)), 'utf8');
    await t.create('.claude/skills/okproof/SKILL.md', skill);
    await mergeMcp(t, cwd);
  }

  if (hookPlan) await applyHooks(t, cwd, hookPlan, opts.yes === true);

  const lines: string[] = [];
  for (const f of t.created) lines.push(`created  ${f}`);
  for (const f of t.updated) lines.push(`updated  ${f}`);
  for (const f of t.skipped) lines.push(`skipped  ${f}`);
  const id = proof.name.replace(/\.md$/, '');
  lines.push('', 'Next steps:');
  lines.push(`  1. Edit .okproof/${proof.name}: one "- [ ]" line per acceptance criterion (or: npx okproof sync --issue <n>).`);
  lines.push('  2. npx okproof check   # prints the [okproof:<id>] tag for each criterion');
  lines.push(`  3. Tag every test that covers a criterion with [okproof:<id>] in its title (${runner}); copy this:`);
  for (const l of tagExample(runner, `${id}.1`).snippet.split('\n')) lines.push(`       ${l}`);
  lines.push('  4. Run your tests with a JUnit reporter, then: npx okproof ingest junit.xml && npx okproof gate');
  if (!opts.workflow) lines.push('  5. Add CI with: npx okproof init --workflow --runner <runner>');
  else lines.push('  5. Commit .github/workflows/okproof.yml and make the "prove" job a required check.');
  if (opts.hooks && hookPlan) {
    const installed = hookPlan.additions.length === 0 || !hookPlan.settingsExists || opts.yes === true;
    if (hookPlan.foreign.length > 0) {
      lines.push(`  Hooks: WARNING ${hookPlan.foreign.join(' and ')} already exist with other content than okproof's, so okproof kept them and did not add a settings entry for them. Review or delete them, then re-run init --hooks.`);
    }
    if (installed && hookPlan.foreign.length < 2) {
      lines.push('  Hooks: the Stop hook blocks the agent from finishing while okproof gate fails; the PreToolUse hook blocks edits under .okproof/.');
      lines.push(`  To remove them: delete ${HOOK_STOP_SCRIPT} and ${HOOK_PROTECT_SCRIPT}, then delete the two entries in ${HOOK_SETTINGS} whose command names those scripts (hooks.Stop and hooks.PreToolUse). Limits: ${HOOKS_DOC}`);
    } else {
      lines.push(`  Hooks: not installed yet. Re-run with --yes to add them to the existing ${HOOK_SETTINGS}.`);
    }
  }
  lines.push('  Tip: protect .okproof/ (the proof files and quarantine.json) with CODEOWNERS (for example "/.okproof/ @your-team") so criteria cannot change without review.');
  return { created: t.created, updated: t.updated, skipped: t.skipped, lines };
}
