# Show HN

## Title options (80 characters or fewer; pick one)

1. Show HN: okproof – checks an agent's "done" against the issue's acceptance criteria
2. Show HN: An auditor that tries to disprove "all criteria implemented and tested"
3. Show HN: okproof – agent said done 5/5, the audit found 1 failed and 1 untested

## URL

https://github.com/okproof/okproof

## First comment (post it right after submitting)

Hi HN. I built okproof because agent-written pull requests keep arriving with "all acceptance criteria implemented and tested" and a green CI, and the claim is never checked against the criteria.

You put the issue's criteria in a proof file in the repo, tag tests with `[okproof:142.1]`, and okproof builds a ledger: met, failed, unproven or untested per criterion. A criterion is met only if a tagged test passed and, as far as it can tell, really asserted something. Untested, flaky and assertion-less tests never count. It works with Playwright Test and anything that writes JUnit XML or CTRF (Jest, Vitest, pytest, Cypress, Go). No runtime dependencies.

The demo (`npm run demo`, Node 22 and Chrome, no API key) replays a fictional agent saying "Done (5/5)". okproof reports 3 met, 1 failed (notes lost on reload, confirmed by replaying in a fresh browser with no model), 1 untested (export has no test).

Limits I want to be upfront about: in the demo the agent and verifier are scripted, so it shows the pipeline, not model quality; the lint for weak tests is a heuristic; ledgers are not signed yet; the Anthropic adapter for the optional verifier is tested against a fake client only. Someone with write access can still edit the criteria, so CODEOWNERS plus required review is the real control (`okproof doctor` checks it).

What I would most like to hear: cases where "all criteria met" would still be wrong. Pilots and reviewers are welcome (docs/adoption.md, docs/reviewers-wanted.md).
