# Maintainers and review policy

## Who maintains okproof

okproof is maintained by one person, Rudra Kumar Pandey, who uses two GitHub
accounts:

- [@hexrkp](https://github.com/hexrkp): primary account, formerly `rudr19`.
- [@okproof](https://github.com/okproof): his own second account, and the owner of the repository.

**Both accounts are the same person.** A review, approval or merge from one of
them is not an independent second review, and nothing here should be read as
one. The project has no independent reviewer today. Independent reviewers are
wanted: see [reviewers-wanted.md](reviewers-wanted.md).

## What review exists today

| Control | State |
| --- | --- |
| Pull request required to change `main` | Yes (ruleset "Protect main") |
| Required status checks | Yes: test matrix, CodeQL analysis, DCO sign-off, dependency review, Action self-test (see `scripts/apply-rulesets.ps1` for the exact names) |
| Approving reviews required | 1. GitHub does not let an author approve their own pull request, so a change by one account is approved by the other. |
| Code-owner review required | Yes. Both accounts are code owners, so each can approve the other's pull requests. |
| Stale approvals dismissed on new pushes | Yes |
| Review conversations must be resolved | Yes |
| Force push and branch deletion | Blocked |
| Linear history | Required |
| Signed commits on `main` | Required. GitHub signs squash merges made through the pull request page, so no one needs a local signing key to merge. |
| `.okproof/`, `.github/`, `action.yml` owned in CODEOWNERS | Yes, by `@okproof` and `@hexrkp` ([CODEOWNERS](../.github/CODEOWNERS)) |

So every change needs passing checks and an approval before it merges. Both
accounts are the same person, so this is a separation of roles and a record of
the review, not an independent review. The repository administrator can still
merge through a pull request without the approval (the ruleset bypass), and
GitHub does not allow a second administrator on a repository owned by a
personal account. Outside contributions are reviewed by the maintainer, which is
a real second pair of eyes on the contribution but not on the maintainer's own code.

## What changes when a second reviewer exists

When someone other than the maintainer agrees to review regularly:

1. Add them to `.github/CODEOWNERS` for `/.okproof/`, `/.github/` and `/action.yml`.
2. Keep `-RequiredApprovingReviewCount 1 -RequireCodeOwnerReview` on, and add `-NoBypass`
   once the repository is owned by an organization with two administrators.
3. Update this page and the OpenSSF Best Practices answers.

Until then the documents say what is true: one person with two accounts,
automated gates, an approval before merge, and independent reviewers wanted.

## Decisions

See "Who decides" in the [README](../README.md#project): small changes need a
pull request with passing checks and maintainer approval; larger ones need a
written proposal open for at least 5 days.

## Succession

If the maintainer stops being able to maintain the project, the licence
(Apache-2.0) lets anyone fork it. Releases come only from the release workflow,
with a provenance attestation, so a fork's builds are distinguishable from
official ones. The project would like a second maintainer with release rights;
that is the other reason independent reviewers are wanted.
