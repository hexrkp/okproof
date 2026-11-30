# Reviewing a pull request with okproof

For a reviewer or tester who does not run builds or tests and does not edit the repository. okproof can
help on the review side, but only with what it already does. This page says what that is and what is not
built yet.

## What works today, read-only

The author (or the author's coding agent) keeps the criteria in `.okproof/<issue>.md` and the tests
tagged `[okproof:<id>]`. CI runs the tests. You then read, and run nothing:

1. **The check run and PR comment** from the okproof Action show each criterion as met, failed,
   unproven, untested, insufficient, flaky, partial or wrong-build, with the evidence level.
2. **Download the CI results** (the JUnit or CTRF artifact) and run
   `npx okproof explain <id> --results <file>` for one criterion, or
   `npx okproof gate --results <file>` for the whole verdict. These read files; they do not run tests.
3. **`npx okproof lint`** reads the test source and flags weak or unrelated assertions. It does not
   execute anything.
4. **`npx okproof check --issue-body <file> --issue <n>`** compares the proof file with the issue text and
   shows criteria that were added, removed or reworded after the issue was written.

## What to check as a reviewer

- Every criterion in the issue has a criterion in the proof file, with the same meaning.
- Every criterion has a test that really asserts it (not an empty or trivial one).
- The pull request did not weaken a criterion: reworded it to be easier, lowered its evidence level, added
  `pre`, or deleted it. Today you read the diff of `.okproof/` for this. Put `.okproof/` under CODEOWNERS
  so a change to it needs your approval (see [trust.md](trust.md)).

## Not built yet

These are roadmap, not features:

- A **criteria-diff check** that lists removed, edited and lowered criteria against the base branch.
- A **reviewer table** in the PR comment: criterion, the test that claims it (file and line), whether that
  test changed in this pull request, and its result.
- **Case tables as criteria**: building criteria from an issue's table of cases (ID, case, expected)
  instead of checkboxes.

Today there is also no way to use okproof without an `.okproof/` folder in the repository, so a reviewer
who cannot add files needs the author to add them first.
