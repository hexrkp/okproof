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
| Approving reviews required | 0. With a single maintainer, GitHub does not let the author approve their own pull request, so requiring 1 would block every change. |
| Code-owner review required | No, for the same reason |
| Stale approvals dismissed on new pushes | Yes |
| Review conversations must be resolved | Yes |
| Force push and branch deletion | Blocked |
| Linear history | Required |
| `.okproof/`, `.github/`, `action.yml` owned in CODEOWNERS | Yes, by `@okproof` and `@hexrkp` ([CODEOWNERS](../.github/CODEOWNERS)) |

So changes are gated by automated checks, and the maintainer reads every change,
but a change by the maintainer is reviewed by the maintainer. Outside
contributions are reviewed by the maintainer, which is a real second pair of
eyes on the contribution but not on the maintainer's own code.

## What changes when a second reviewer exists

When someone other than the maintainer agrees to review regularly:

1. Add them to `.github/CODEOWNERS` for `/.okproof/`, `/.github/` and `/action.yml`.
2. Run `scripts/apply-rulesets.ps1 -RequiredApprovingReviewCount 1 -RequireCodeOwnerReview`
   (add `-NoBypass` once there are two admins).
3. Update this page and the OpenSSF Best Practices answers.

Until then the documents say what is true: one maintainer, automated gates,
independent reviewers wanted.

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
