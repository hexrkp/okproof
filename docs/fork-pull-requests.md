# Fork pull requests and the split-trust workflow

## What happens to a fork pull request in the default workflow

`okproof init --workflow` writes one workflow on the `pull_request` trigger. On a pull
request from a fork GitHub gives that job a read-only token and no secrets. The gate
still runs and still fails the check, but okproof cannot publish the check run or the
comment (it writes the job summary instead), so a fork contributor gets no feedback on
the pull request itself.

## The risk: the pull request's code runs in the privileged job

In that single workflow the same job runs the pull request's own `npm ci` and test
command, and then the okproof action, with `pull-requests: write` and `checks: write`
on a same-repository branch. The pull request's code runs before the gate, so it can
write any results file it likes, change files the later steps use, or poison cached
files, and so make the job post or publish under the workflow's identity. That
contradicts the premise in [trust.md](trust.md): the evidence has to be something the
author of the pull request cannot write.

## When to use the split workflow

Use it when outside contributors (forks) open pull requests, or when you do not want
branch authors' code to share a job with a write token. For a private repository with
only trusted committers the single workflow is simpler.

```
npx okproof init --workflow --split
```

This writes two files instead of one, and does not write `okproof.yml`:

1. `.github/workflows/okproof-tests.yml`, workflow name `okproof tests`, on
   `pull_request`. Permissions are `contents: read` only, no secrets. It runs your
   install and test steps (the same ones the single workflow uses for your `--runner`),
   then uploads the artifact `okproof-results`: the results file and `okproof-pr.json`
   (pull request number, head commit, merge commit, base branch).
2. `.github/workflows/okproof-gate.yml`, name `okproof gate`, on `workflow_run` of
   `okproof tests` (completed), only when the triggering run was a pull request run
   that finished or failed (not cancelled). Permissions: `contents: read`,
   `pull-requests: read`, `checks: write`, `actions: read`.

## How the gate works

The gate job never runs the pull request's code:

- It downloads `okproof-results` from the triggering run (`run-id` and `github-token`
  in the `with:` of the pinned `actions/download-artifact`) into `$RUNNER_TEMP`.
- A small node step reads `okproof-pr.json` and validates every field: the pull
  request number is a positive integer, the head and merge commits are 40 lowercase
  hex characters, the base ref is a plain branch name (checked with string code), and
  the head commit equals `workflow_run.head_sha`, which only GitHub sets. The values
  leave the step through `GITHUB_OUTPUT` with a random heredoc delimiter.
- A second step asks the GitHub API for that pull request and refuses to go on unless
  its head commit and base branch are the ones the artifact claims. A fork cannot make
  the gate judge or label another pull request's commit.
- `actions/checkout` fetches the validated head commit with `persist-credentials: false`.
  It is data for okproof (proof files, test sources for lint and the tamper guard).
  No `npm`, `npx` or script from it is run.
- The pinned okproof action runs with `runtime: published`, so okproof is the
  signature-checked package of the pinned release and never the pull request's tree.
  `runtime: source` is refused on `workflow_run` events anyway.
- A last step publishes the check run named `okproof` on the pull request head commit
  with the gate outcome. The ledger itself is in the job summary of the gate run.

Every third-party action is pinned to a full commit SHA, expressions appear only in
`env:` and `with:`, never inside `run:`.

## What it does NOT protect

- A fork's tests can still write any results file. The gate judges those results. The
  split removes the pull request's ability to tamper with the okproof runtime, the
  check run and (if you add it) the attestation. It does not stop a dishonest results
  file. Required review of the tests, CODEOWNERS on the proof folder, and the tamper
  guard (which fails on deleted tests, `.skip`, `.only`, rewritten snapshots) address
  that.
- Attestation is left out of the split template: signing needs `id-token: write` and
  `attestations: write`, and the subject would be results the pull request produced.
  Add it only after you have decided that is acceptable.
- Not carried over, because okproof reads them from the `pull_request` event payload,
  which a `workflow_run` event does not have: the pull request comment, the
  `okproof-criteria-change` and `okproof-test-change` label overrides (a guard
  failure cannot be overridden by label in the gate run), and linked-issue detection
  from the pull request body (`Closes #N`). Set the `issue` input in the gate if you
  need a fixed issue. The check run has no annotations.
- The tamper and criteria guards compare with the base branch and need the gate's
  checkout to fetch it. In a private repository the credential-less checkout cannot
  fetch it; then the gate fails (fail closed). Set `criteria-guard: 'false'` and
  `tamper-guard: 'false'` only if you accept that.

## GitHub settings and approvals

- A `workflow_run` workflow runs from the default branch's copy of the file. Merge
  both workflow files to the default branch first; changes to them in a pull request
  do not take effect until merged, and the name in `workflows: [...]` must match the
  `name:` of the tests workflow exactly.
- Workflows of first-time contributors need a maintainer's approval before the tests
  run (Settings, Actions, General, "Approve and run workflows from fork pull
  requests"). The gate follows when the tests run completes.
- Keep the repository setting "Send write tokens to workflows from pull requests"
  **off**, and keep "Send secrets and variables to workflows from pull requests" off.
  Never switch to `pull_request_target` to get comments on fork PRs.
- Make the check `okproof` (published by the gate) required in branch protection, not
  the tests job.

## Manual setup without init

Create the two files above by hand, or copy the output of `okproof init --workflow
--split` into a scratch directory and adapt it. The rules to keep: the test workflow
has `contents: read` and no secrets; the gate workflow is triggered by `workflow_run`,
downloads the artifact as data, validates the identity against the API, checks out the
head commit with `persist-credentials: false` without running anything from it, and
uses `okproof/okproof@<full commit sha>` with `runtime: published`.

## Which commit the results belong to

The gate runs in a different workflow from the tests, so `GITHUB_SHA` there (the default branch, on `workflow_run`) says
nothing about them. When a results file does not record its own commit (`okproof.commit`), the generated gate passes the pull
request head it already checked against GitHub's record of the run as `OKPROOF_RECORDED_COMMIT`, and `expect-commit` compares
that. A results file that records its own commit still takes precedence.
