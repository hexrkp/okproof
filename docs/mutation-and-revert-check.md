# Mutation evidence and `revert-check`

A test tag is a claim. okproof has three ways to test that claim without a model, each
stronger and slower than the last:

1. **`okproof lint`** reads test source and flags tests with no assertion or only trivial ones.
   Static, heuristic, seconds.
2. **`okproof diff`** (differential proof) runs the tests on the PR base and on HEAD. A
   criterion whose tests also pass on the base does not prove the change.
3. **`okproof revert-check`** reverts each changed source file in a throwaway worktree and
   re-runs the tests. If the tests that claim a criterion stay green with the change gone, they
   do not cover it (`uncovered`).

`revert-check` is a coarse, cheap form of mutation testing: the mutation is "the whole change to
this file", chosen by the PR itself, so there is no mutant catalogue to configure and no
equivalent-mutant problem. It answers "do these tests notice this change at all?".

## What mutation testing would add

A mutation tool changes small pieces of code (a comparison, a constant, a branch) and counts
how many changes the tests notice. That grades test strength inside the changed lines, which
`revert-check` cannot: a test can notice that a file is gone and still miss a flipped condition.

## Deferred: `okproof revert-check --mutate`

Not built, on purpose, for now:

- It needs a mutation engine per language. Writing one is a large project, and delegating to a
  third-party tool means a runtime dependency or a subprocess contract per ecosystem. okproof
  keeps zero runtime dependencies.
- A run costs minutes to hours, so it would need to be label-triggered or scheduled, and the Action
  would need a time budget and a way to report "not run" without failing the gate.
- Results are noisy (equivalent mutants, timeouts), so a gate on a mutation score needs a policy
  design of its own (thresholds, per-criterion scope, quarantine).

Until then the contract is: `revert-check` for "do the tests notice the change", and an
existing mutation tool run outside okproof if a team wants line-level strength. A future
`--mutate` would reuse `revert-check`'s worktree and per-criterion reporting, and would add its
result as evidence at E3, never as a way to turn an unmet criterion into a met one.
