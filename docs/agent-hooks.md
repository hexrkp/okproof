# Claude Code hooks: enforce the loop

`okproof init --agents` teaches an agent to check `okproof_status` before it says "done", but nothing
forces it to. `okproof init --hooks` adds two Claude Code hooks
that do:

| Hook | What it does |
| --- | --- |
| `Stop` (`.claude/hooks/okproof-stop.mjs`) | Runs `okproof gate --json` when the agent is about to finish. While the gate fails (a criterion is failed, flaky, unproven or untested) it exits 2 with the unmet criteria on stderr, and Claude Code keeps the agent working. |
| `PreToolUse` on `Edit`, `Write`, `MultiEdit` (`.claude/hooks/okproof-protect.mjs`) | Exits 2 for a file inside a `.okproof/` folder, so the agent cannot make a check pass by rewriting the criteria. |

```bash
npx okproof init --hooks          # creates .claude/settings.json and the two scripts
npx okproof init --hooks --yes    # also merges into a settings.json you already have
```

## What init writes, and what it never does

- If `.claude/settings.json` does not exist, it is created. If it exists, init prints exactly which entries it
  would add and changes nothing until you re-run with `--yes`. It then adds one group under `hooks.Stop` and one
  under `hooks.PreToolUse` and keeps every other key and every hook of yours. The file is rewritten as JSON with
  two-space indentation, so a hand-formatted file is reformatted (its content is kept).
- Running it again changes nothing: an entry is recognised by its script name.
- If the settings file is not valid JSON (comments and trailing commas are not valid there either), or `hooks`,
  `hooks.Stop` or `hooks.PreToolUse` has an unexpected shape, init stops with a message and writes nothing at all.
- The scripts are plain Node with no dependencies. An existing script of the same name is never overwritten,
  so to take a newer version of a script delete it and run init again.
- The commands in the settings are fixed text (`node "$CLAUDE_PROJECT_DIR/.claude/hooks/okproof-stop.mjs"`).
  Nothing from the hook input is ever put into a command line.

## Behaviour in detail

**Stop hook.** It runs the pinned release (`npx okproof@<version> gate --json`, the version of the okproof that
wrote the script). It blocks only when the gate prints a report with `ok: false`. It allows the stop when it
is unsure: no `.okproof/` folder, unreadable hook input, `npx` missing or offline, a timeout (100 seconds), or
any other failure. It never blocks twice in a row: Claude Code sets `stop_hook_active` to true on the stop that
follows a block, and the script lets that one through. The gate reads the committed ledgers, so the agent must
run its tests and `okproof ingest` first; a repository that has only the placeholder proof file from
`okproof init` is "not done" until the placeholder is replaced.

Set `OKPROOF_CLI=/path/to/okproof/dist/src/cli.js` to run a local checkout instead of `npx`.

**Protect hook.** It checks the path as written, relative to `CLAUDE_PROJECT_DIR`, and blocks any path that has a
folder named `.okproof` in it (also inside a package of a monorepo). To edit a proof file yourself, start Claude
Code with `OKPROOF_ALLOW_PROOF_EDIT=1` in the environment.

## Limits

These hooks raise the cost of skipping the check; they are not a security boundary.

- The protect hook covers only the three edit tools. A shell command (`sed -i`, `echo > file`, `git checkout`)
  can still change `.okproof/`, and symbolic links are not followed. Keep `.okproof/` under CODEOWNERS, and keep
  the CI gate (`okproof gate --base`, the criteria guard) as the real check.
- An agent that may edit `.claude/` can remove the hooks. Protect that folder in review too.
- The hooks only run in Claude Code. Other agents need their own enforcement; the CI gate covers all of them.
- The hook contract used here (hook input as JSON on stdin; `tool_name` and `tool_input.file_path`;
  `stop_hook_active`; exit code 2 with a message on stderr blocks) is Claude Code's documented one at the time of
  writing. If a later version changes it, the scripts are written to allow rather than block when the input is not
  what they expect.

## Remove the hooks

1. Delete `.claude/hooks/okproof-stop.mjs` and `.claude/hooks/okproof-protect.mjs`.
2. In `.claude/settings.json`, delete the two groups whose `command` mentions those scripts: the one under
   `hooks.Stop` and the one under `hooks.PreToolUse` (matcher `Edit|Write|MultiEdit`). Remove an event's list if it
   is now empty. Leave your own hooks and settings alone.
3. If `.claude/settings.json` only held those hooks, delete the file.

Deleting only the scripts is not enough: the settings would still name them, and Claude Code would report a
hook error on each stop and each edit.
