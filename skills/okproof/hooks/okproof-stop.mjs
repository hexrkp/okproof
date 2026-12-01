// okproof Stop hook (written by `okproof init --hooks`). Plain Node, no dependencies.
//
// Claude Code runs this when the agent is about to finish. It runs `okproof gate --json`; while the gate
// fails (a criterion is failed, flaky, unproven or untested) it exits 2 with the gate output on
// stderr, which tells the agent to keep working. It never blocks twice in a row: when the hook
// input says stop_hook_active is true the agent is already continuing because of a block, so it is let go.
//
// It allows the stop (exit 0) whenever it is unsure: unreadable input, no .okproof/ folder, the
// gate could not run (no npx, no network, timeout) or exited with a usage error.
//
// To remove: delete this file and the okproof "Stop" entry in .claude/settings.json.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// Exact version, so a session never runs whatever the registry serves that day.
const PACKAGE = 'okproof@__OKPROOF_VERSION__';
const MAX_SHOWN = 4000;

function allow() {
  process.exit(0);
}

let input = {};
try {
  const parsed = JSON.parse(readFileSync(0, 'utf8'));
  if (parsed !== null && typeof parsed === 'object') input = parsed;
} catch {
  allow();
}

if (input.stop_hook_active === true) allow();

const root = process.env.CLAUDE_PROJECT_DIR || (typeof input.cwd === 'string' && input.cwd) || process.cwd();
if (!existsSync(join(root, '.okproof'))) allow();

// OKPROOF_CLI: path to a local okproof cli.js (a checkout or a test build). Otherwise npx runs the pinned release.
// All arguments are fixed text; nothing from the hook input reaches a command line.
// --json makes the verdict unambiguous: only a parsed gate report with ok: false blocks. A node or npx
// failure (which also exits 1) prints no such report, so it is treated as "could not run" and allows.
const local = process.env.OKPROOF_CLI;
const run = local
  ? spawnSync(process.execPath, [local, 'gate', '--json'], { cwd: root, encoding: 'utf8', timeout: 100000 })
  : spawnSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', [PACKAGE, 'gate', '--json'], { cwd: root, encoding: 'utf8', timeout: 100000, shell: process.platform === 'win32' });
if (run.error || run.status !== 1) allow();

let report;
try {
  report = JSON.parse(run.stdout);
} catch {
  allow();
}
if (report === null || typeof report !== 'object' || report.command !== 'gate' || report.ok !== false) allow();

const lines = [];
for (const p of Array.isArray(report.problems) ? report.problems : []) lines.push(`- ${String(p)}`);
for (const d of Array.isArray(report.dirs) ? report.dirs : []) {
  for (const l of Array.isArray(d.ledgers) ? d.ledgers : []) {
    for (const c of Array.isArray(l.criteria) ? l.criteria : []) {
      if (c && c.verdict !== 'met') lines.push(`- ${String(c.id)} is ${String(c.verdict)}: ${String(c.text)}`);
    }
  }
}
const NL = String.fromCharCode(10);
let shown = lines.join(NL);
if (shown.length > MAX_SHOWN) shown = `${shown.slice(0, MAX_SHOWN)}${NL}...(list cut; run okproof gate for all of it)`;
process.stderr.write(
  [
    'okproof: not done. Some acceptance criteria are not proven by passing tests. Fix that before you finish.',
    '',
    shown,
    '',
    'Tag tests with [okproof:<id>], run them, ingest the results (okproof ingest), and re-run okproof gate. ' +
      'Do not edit .okproof/ to make this pass; if a criterion is wrong, tell the user.',
    '',
  ].join(NL),
);
process.exit(2);
