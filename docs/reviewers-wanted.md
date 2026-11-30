# Reviewers wanted

okproof has one maintainer, and he uses two GitHub accounts, so no change to the project has ever had an
independent review (see [maintainers.md](maintainers.md)). That is a real weakness for a tool whose job is to
distrust claims. If you can spare a few hours, an independent review is the most useful contribution you can make.

## Invite message (copy, adapt, send)

> Hi {{name}}. I maintain okproof, a small open source tool (Apache-2.0, no runtime dependencies) that checks
> a pull request's "done" against the acceptance criteria in its issue. It is built to be hard for an AI agent
> to game, and it is reviewed only by me, which is not good enough for that claim. Would you be willing to do an
> independent review? Pick whichever fits you: a read of the gate and ledger logic, a try to fool the weak-test
> lint, or a review of the next pull request. You would be listed as a reviewer (and, if you want, a code owner
> for `.okproof/`, `.github/` and `action.yml`), and credited for anything you find. The checklist is in
> docs/reviewers-wanted.md. https://github.com/okproof/okproof

## What a reviewer can do

- **Review pull requests.** Approving or requesting changes on any open PR counts. Say in the review what you checked and what you did not.
- **Attack the gate.** Try to make `okproof gate` say "proven" for a criterion that did not pass. That is the project's core claim; a working attack is a high-value report (private, per [SECURITY.md](../SECURITY.md), if it is exploitable).
- **Attack the weak-test lint.** Write a tagged test that asserts nothing real but is not flagged. These are public issues (label `bug`).
- **Read the supply chain.** Workflows, release process, ruleset: [RELEASING.md](../RELEASING.md), `.github/workflows/`, `scripts/apply-rulesets.ps1`.

## Reviewer checklist

Copy this into your review.

- [ ] I read the change and the tests, not only the description.
- [ ] I ran `npm ci && npm test` (or say which part skipped, for example the Chrome-dependent tests).
- [ ] The change does one thing and says what and why.
- [ ] There is a test that fails without the change.
- [ ] Untested, flaky, skipped and assertion-less results still never count as proven.
- [ ] No new runtime dependency, no `RegExp` built from input, no secrets or tokens in code, tests or logs.
- [ ] Docs and the "Unreleased" changelog entry match what the code does, with nothing described as shipped that is not.
- [ ] I could not find a way for an author (human or agent) to make this pass without doing the work, or I describe how.
- [ ] I am not the author, and I am not the same person as the author (a second account does not count).

## What you get

Credit in the changelog and in advisories if you find something, a say in the review policy, and, if you
review regularly, a place in `CODEOWNERS` so that your approval can become a required one. The maintainer
will switch on required approvals once you are there (see "What changes when a second reviewer exists" in
[maintainers.md](maintainers.md)).

Contributions follow [CONTRIBUTING.md](../CONTRIBUTING.md) and the [Code of Conduct](../CODE_OF_CONDUCT.md). Reviewing
does not require signing the CLA; contributing code does.
