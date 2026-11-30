# Reddit

Check each subreddit's self-promotion rules before posting; some require a flair or a ratio of other contributions. Do not cross-post the same text everywhere on the same day.

## Title options

1. I built a tool that checks an AI agent's "done" against the issue's acceptance criteria
2. Agent said "5/5 implemented and tested". The audit found 1 failing and 1 with no test
3. okproof: per-criterion proof for agent-written PRs (Playwright, Jest, pytest, any JUnit runner)

## Body (general programming and testing communities)

Agent-written PRs often end with "all acceptance criteria are implemented and tested", and CI is green. That claim is not checked against the criteria.

okproof puts the criteria in a file in the repo, lets tests claim them by tag (`[okproof:142.1]`), and builds a ledger per criterion: met, failed, unproven, untested. Untested, flaky and assertion-less tests never count as met. It works with Playwright Test and any runner that writes JUnit XML or CTRF, and has zero runtime dependencies.

The demo (`npm run demo`, Node 22 + Chrome, no API key): an agent says "Done (5/5)"; okproof says 3 met, 1 failed (notes vanish after reload, confirmed by a model-free replay in a fresh browser), 1 untested.

Honest limits: in the demo the agent and verifier are scripted; the weak-test lint is a heuristic; ledgers are not signed yet. Repo: https://github.com/okproof/okproof

I would like feedback on false negatives (cases where it says met and should not) and on setup friction with your runner.

## Shorter body (r/node, r/typescript, r/QualityAssurance and similar)

Small open source tool (Apache-2.0, no runtime deps) that audits "done" on PRs against the acceptance criteria in the issue. `npx okproof init` sets up proof files, a workflow and agent instructions. Runs with Playwright, Jest, Vitest, pytest, Cypress or anything that writes JUnit XML. Looking for a few pilot repos and critical reviewers: https://github.com/okproof/okproof
