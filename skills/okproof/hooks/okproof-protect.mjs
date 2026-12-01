// okproof PreToolUse hook (written by `okproof init --hooks`). Plain Node, no dependencies.
//
// Blocks Edit, Write and MultiEdit on files inside a .okproof/ folder (the proof files), so an agent
// cannot make a failing check pass by rewriting the criteria. Exit 2 with a message on stderr blocks.
// Set OKPROOF_ALLOW_PROOF_EDIT=1 in the environment that starts Claude Code to allow such an edit.
//
// It allows (exit 0) whenever it is unsure: unreadable input, another tool, no file path.
// Limits: it checks the path as written (symbolic links are not followed) and only the three edit
// tools; a shell command such as `sed -i` or `echo > file` is not covered. Keep .okproof/ under CODEOWNERS.
//
// To remove: delete this file and the okproof "PreToolUse" entry in .claude/settings.json.
import { readFileSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';

const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit']);

function allow() {
  process.exit(0);
}

if (process.env.OKPROOF_ALLOW_PROOF_EDIT === '1') allow();

let input;
try {
  input = JSON.parse(readFileSync(0, 'utf8'));
} catch {
  allow();
}
if (input === null || typeof input !== 'object') allow();
if (!EDIT_TOOLS.has(input.tool_name)) allow();
const file = input.tool_input && typeof input.tool_input === 'object' ? input.tool_input.file_path : undefined;
if (typeof file !== 'string' || file === '') allow();

const root = resolve(process.env.CLAUDE_PROJECT_DIR || (typeof input.cwd === 'string' && input.cwd) || process.cwd());
const rel = relative(root, resolve(root, file));
// A path outside the project is not ours to judge.
if (rel === '' || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) allow();

// Any path segment named .okproof (the project's own folder, or one inside a package of a monorepo).
// Compared case-insensitively: on Windows and macOS .OKPROOF is the same folder.
const parts = rel.split(sep);
if (parts.slice(0, -1).some((p) => p.toLowerCase() === '.okproof')) {
  process.stderr.write(
    `okproof: blocked. ${file} is inside .okproof/, the proof files that define "done". ` +
      'Do not change the criteria to make a check pass. If a criterion is wrong, tell the user and let them change it ' +
      '(they can set OKPROOF_ALLOW_PROOF_EDIT=1 when starting Claude Code).\n',
  );
  process.exit(2);
}
allow();
