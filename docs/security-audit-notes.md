# Security audit notes (run 1, quick profile)

A source-only audit of `main` at commit `c0e1a64`, done with a structured method: coarse coverage units, one wave of
independent hunters, a coverage critic, and a fresh verifier for every candidate. **It is partial coverage by design.** No
target code was executed: the host had no OS-enforced sandbox, so anything that needed a run is recorded as a
validation plan, and the regression tests added with the fixes are what exercise the behaviour. Read this page as "what
one pass found and what was changed", never as "okproof has been audited".

## What was found and fixed

| Issue | Boundary | Change |
| --- | --- | --- |
| A finding's `rev` reached `git show` as an option (`--output=...`), with no `--allow-commands` | a findings file or agent, to a file write | `rev` is rejected if empty, dash-leading or holds NUL/CR/LF, resolved to a commit id first, and passed after `--end-of-options` |
| `verify-findings` confined `file` lexically, so a committed symlink acted as a read oracle | a checkout, to files outside it | the path is realpath-confined; a symlink leaf or an escaping parent is `unverified` |
| MCP `okproof_status` `results` was re-split on newlines and expanded as a glob after the path check | an agent, to files outside the working directory | one path only (no newline, NUL, `*`, `?`), read literally; `format` is limited to `junit` or `ctrf` |
| Ledger and proof writes followed a symlink planted at the leaf | a checkout, to files the runner can write | writes refuse symlinks and non-regular files; `init` does too |
| `decodeEntities` scanned to the end of the value for every `&` (quadratic) | a results file, to a stalled job | the `;` search stops after 10 characters |
| The linked-issue regex had adjacent whitespace quantifiers (quadratic) | a PR body, to a stalled step | a linear scan, one-pass comment stripping, a 64 KiB cap |
| `--check-links` kept links by string prefix and followed redirects | a page under test, to requests from the runner | parsed origin comparison, no userinfo, manual redirects (cross-origin ones are skipped) |
| `verify --replay-only` took its base URL from a committed repro file with no scheme or host check | a repo checkout, to the runner's browser | `http`/`https` only; a repro-sourced loopback, link-local or private host needs an explicit `--url` |
| The release job relied on external settings for "a `v*` tag on main"; it published a second pack of the tree | a release, to npm | the job checks the tag pattern and `main` ancestry before any build or publish step, and publishes the attested tarball |

Hardening notes that were also applied: markdown and HTML escaping in PR comments and findings reports; control
characters stripped from log and report text; workflow-command escaping for file names; size caps and regular-file
checks on proof and ledger readers; `diff`/`revert-check`/`mutate` skip symlinked paths and never run an external diff
or textconv filter; a scrubbed environment and a total time budget for repro commands; a bounded MCP request queue;
per-call timeouts and capped problem logs in the browser driver; validated `--max-steps`, `--budget-tokens` and
viewport ranges; `okproof attestation verify` can pin the signing workflow and ref and checks the ledger against its
signed result; checkouts no longer persist the token; the DCO check needs a sign-off that matches the author or the
committer; the Action self-test re-runs when an override label changes.

## What was looked at and held

Command execution is behind `--allow-commands` (and, for the MCP server, the operator flag **and** the agent's request).
`--test` and `--base` never reach a shell from pull-request data. The Action reads pull-request fields through `env:`,
not inline expressions; every third-party action is pinned by SHA; there is no `pull_request_target` or `workflow_run`.
The Action's artifact upload, comment marker and check-run reuse are confined to the token's own identity.

## Left as it is, and why

- **The unauthenticated local CDP port** used by `okproof verify`: any local process can attach. Switching to
  `--remote-debugging-pipe` is a larger change to the driver. It is described in [trust.md](trust.md).
- **Navigation scope is checked after the fact** for clicks and redirects (the next action is refused and the run reports
  REFUSED); the request that causes the navigation is still sent. A request-level block needs a second `Fetch` listener
  that could not be tested without a browser.
- **Override labels are not bound to a commit.** A label a maintainer applied stays after later pushes, and a re-run reuses
  the old event. Use "dismiss stale approvals" rulesets and re-review after pushes. The self-test now re-runs when a label
  is added or removed.
- **`OKPROOF_SIDE`** tells the test command which side it runs on, so a hostile author can pass on head and fail on base.
  The differential and mutation verdicts are advisory against an adversarial author, not tamper-proof.
- **A hostile test command still runs with the maintainer's environment** in `diff`, `revert-check` and `mutate` (it is
  the same exposure as the normal test step). Run these on `pull_request` without secrets, never on `pull_request_target`,
  and with `persist-credentials: false`.
- **`runtime: source`** builds and runs the action folder's code. Do not combine it with a write token on untrusted PRs.
- **CLA and DCO checks run from the pull request's own merge commit**, so its author can edit them. They are reminders, not
  controls; enforce them with a repository ruleset.
- **The check-run `external_id` selector** (a consumer job literally named `okproof` can be matched) is a functional edge
  case, not attacker-driven, and changing it would stop existing check runs being reused.
- **`expandResults` accepts absolute paths and `..`** in `--results` specs: the flag is chosen by whoever runs the command.
  If a workflow ever derives `results` from pull-request content, confine it first.

## Needs an owner-observed check

- The release gate above is now enforced in the workflow. The `npm` environment's deployment rule (limit it to the `v*`
  tag pattern, add required reviewers) and a tag ruleset on `v*` still add defence in depth; they are repository settings
  the source cannot show.
- The `mcp-registry`, `release-assets` and `move-major-tag` jobs have no protected environment. They run after `publish`
  succeeds, so they inherit its gate, but a protection rule on an environment would not apply to them.

## Not covered by this pass

Deferred under the quick profile and worth a later pass: `cla-check`, `pages`, `scorecard`, `stale` workflows and the
non-action scripts; the VS Code extension (workspace-trust declaration, file opens from ledger content); the two-actor
sequence check's cookie isolation; `--login` module import and `--storage-state` parsing; `report.ts`, `explain.ts`,
`suggest.ts`, `brief-check.ts`, `techniques.ts` and `doctor.ts` over untrusted ledgers and proofs; the model-driven action
loop as an AI trust boundary (page text to prompt to action).
