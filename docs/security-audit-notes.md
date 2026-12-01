# Security audit notes (two passes, quick profile)

A source-only audit of `main`, done with a structured method: coarse coverage units, one wave of independent hunters, a
coverage critic, and a fresh verifier for every candidate. The first pass read `main` at commit `c0e1a64`; a second pass read
the units the first one deferred. **It is partial coverage by design.** No target code was executed: the host had no
OS-enforced sandbox, so anything that needed a run is recorded as a validation plan, and the regression tests added with the
fixes are what exercise the behaviour. Read this page as "what two passes found and what was changed", never as "okproof has
been audited".

## What was found and fixed

| Issue | Boundary | Change |
| --- | --- | --- |
| A finding's `rev` reached `git show` as an option (`--output=...`), with no `--allow-commands` | a findings file or agent, to a file write | `rev` is rejected if empty, dash-leading or holds NUL/CR/LF, resolved to a commit id first, and passed after `--end-of-options` |
| `verify-findings` confined `file` lexically, so a committed symlink acted as a read oracle | a checkout, to files outside it | the path is realpath-confined; a symlink leaf or an escaping parent is `unverified` |
| MCP `okproof_status` `results` was re-split on newlines and expanded as a glob after the path check | an agent, to files outside the working directory | one path only (no newline, NUL, `*`, `?`), read literally; `format` is limited to `junit` or `ctrf` |
| Ledger and proof writes followed a symlink planted at the leaf | a checkout, to files the runner can write | writes refuse symlinks and non-regular files; `init` does too |
| `decodeEntities` scanned to the end of the value for every `&` (quadratic) | a results file, to a stalled job | the `;` search stops after 10 characters |
| The linked-issue regex had adjacent whitespace quantifiers (quadratic) | a PR body, to a stalled step | a linear scan, one-pass comment stripping, a 64 KiB cap |
| The Python trivial-assertion regex had adjacent blank quantifiers (quadratic) | a test file, to a stalled lint | a linear pattern and a per-line length cap |
| `--check-links` kept links by string prefix and followed redirects | a page under test, to requests from the runner | parsed origin comparison, no userinfo, manual redirects (cross-origin ones are skipped) |
| `verify --replay-only` took its base URL from a committed repro file with no scheme or host check | a repo checkout, to the runner's browser | `http`/`https` only; a repro-sourced loopback, link-local or private host needs an explicit `--url` |
| The release job relied on external settings for "a `v*` tag on main"; it published a second pack of the tree | a release, to npm | the job checks the tag pattern and `main` ancestry before any build or publish step, and publishes the attested tarball |

Hardening notes that were also applied: markdown and HTML escaping in PR comments and findings reports; control characters
stripped from log and report text; workflow-command escaping for file names; size caps and regular-file checks on proof,
ledger and JSON readers, with the gate failing closed when a file it needed was skipped; `diff`/`revert-check`/`mutate` skip
symlinked paths, never run an external diff or textconv filter, and no longer pass secret-looking environment variables to the
test command; a scrubbed environment and a total time budget for repro commands; a bounded MCP request queue; per-call
timeouts and capped problem logs in the browser driver; validated `--max-steps`, `--budget-tokens` and viewport ranges;
`okproof attestation verify` can pin the signing workflow and ref and checks the ledger against its signed result; checkouts
no longer persist the token; the DCO check needs a sign-off that matches the author or the committer; the Action self-test
re-runs when an override label changes; `runtime: source` is refused on `pull_request_target` and `workflow_run`.

## Second pass: the units the first pass deferred

CI workflows and repository scripts, the VS Code extension, the two-actor sequence and authentication code, the read-only
commands and the Claude Code hooks, and the model-driven action loop were each read by an independent hunter. None produced a
confirmed finding; one produced a candidate (the quadratic Python regex above), and their hardening notes were applied:

- lint and the proof, ledger and JSON readers refuse symlinks and non-regular files and cap what they read;
- `review` and the worktree commands end their `git diff` arguments with `--`; `doctor` validates its API URL like the other
  network callers and rejects `..` in a repository name;
- the `PreToolUse` hook also covers `NotebookEdit` and Windows path forms (trailing dots and spaces, `::$DATA`, 8.3 names,
  symlinks) and a custom proof folder (`OKPROOF_PROOF_DIRS`); the `Stop` hook runs its pinned `npx` from a neutral directory;
  `okproof init --hooks` keeps, flags and does not wire a pre-existing hook script whose content differs;
- the verifier puts page content in delimited blocks it declares untrusted, validates repro files before replay, can bound a
  run with `--timeout`, and lets the second actor carry its own identity;
- the VS Code extension validates ledger shapes, never lets one bad file stop the rest, caps what it reads and declares its
  Workspace Trust and virtual-workspace support;
- OpenSSF Scorecard's pinned-dependency findings: the Docker image installs a hash-checked tarball and the release workflow
  checks the `mcp-publisher` archive against a pinned SHA-256 before verifying its signature.

## What was looked at and held

Command execution is behind `--allow-commands` (and, for the MCP server, the operator flag **and** the agent's request).
`--test` and `--base` never reach a shell from pull-request data. The Action reads pull-request fields through `env:`, not
inline expressions; every third-party action is pinned by SHA; there is no `pull_request_target` or `workflow_run` trigger.
The Action's artifact upload, comment marker and check-run reuse are confined to the token's own identity. The CLA check
cannot be satisfied by a quoted phrase or another person's comment. The Pages workflow runs only on `main` and never from a
pull request, and the site build escapes the markdown source and allows only `http`, `https` and `mailto` links. The model
tool set is fixed (no evaluate, no raw CDP), and credentials are stripped from requests to any origin but the app's.

## Left as it is, and why

- **The unauthenticated local CDP port** used by `okproof verify`: any local process can attach. Switching to
  `--remote-debugging-pipe` is a larger change to the driver that needs a live browser to test. It is described in
  [trust.md](trust.md).
- **Navigation scope is checked after the fact** for clicks and redirects (the next action is refused and the run reports
  REFUSED); the request that causes the navigation is still sent. A request-level block needs a second `Fetch` listener
  that could not be tested without a browser.
- **Override labels are not bound to a commit.** GitHub exposes no push time that an author cannot forge (commit dates are
  author-set), so a label a maintainer applied stays after later pushes. Use "dismiss stale approvals" rulesets and re-review
  after pushes. The self-test now re-runs when a label is added or removed.
- **`OKPROOF_SIDE`** tells the test command which side it runs on, so a hostile author can pass on head and fail on base.
  The differential and mutation verdicts are advisory against an adversarial author, not tamper-proof.
- **The test command still runs with the rest of the maintainer's environment** in `diff`, `revert-check` and `mutate`; only
  secret-looking names are removed (`--inherit-env` turns that off). Run these on `pull_request` without secrets, never on
  `pull_request_target`, and with `persist-credentials: false`.
- **CLA and DCO checks run from the pull request's own merge commit**, so its author can edit them. They are reminders, not
  controls; enforce them with a repository ruleset.
- **The check-run `external_id` selector** (a consumer job literally named `okproof` can be matched) is a functional edge
  case, not attacker-driven, and changing it would stop existing check runs being reused.
- **`expandResults` accepts absolute paths and `..`** in `--results` specs: the flag is chosen by whoever runs the command.
  If a workflow ever derives `results` from pull-request content, confine it first.
- **Branch protection settings** that OpenSSF Scorecard reports (rules not applied to administrators, one required approval,
  no last-push approval) are repository settings, not code. Two accounts cannot satisfy a two-approval rule, and applying the
  rules to administrators removes the owner's bypass: both are owner decisions.

## Needs an owner-observed check

- The release gate above is now enforced in the workflow. The `npm` environment's deployment rule (limit it to the `v*`
  tag pattern, add required reviewers) and a tag ruleset on `v*` still add defence in depth; they are repository settings
  the source cannot show. Pin each required check to the GitHub Actions app (integration id) in the ruleset.
- The `mcp-registry`, `release-assets` and `move-major-tag` jobs have no protected environment. They run after `publish`
  succeeds, so they inherit its gate, but a protection rule on an environment would not apply to them.
- The `github-pages` environment should have a deployment branch policy limited to `main`.

## Not covered by either pass

Anything that needs running the code in a sandbox (timings, real browser behaviour, real `git` option parsing): the
regression tests added with the fixes are what exercise those paths. A full audit (profile `deep`) would also split each unit
by lifecycle mode and repeat the critic until it has nothing left to add.
