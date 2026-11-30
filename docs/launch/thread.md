# Thread (7 posts)

Attach a screen recording of the demo (see `demo-script.md`) or a screenshot of `examples/demo/out/ledger-101.md` to post 2. Trim if your platform counts characters differently.

**1**
An AI agent finished a pull request and wrote: "All 5 acceptance criteria are implemented and tested. Done."
CI was green.
I built okproof to check that sentence against the issue's actual criteria. Here is what it found.

**2**
okproof's verdict on that PR:
3 met · 1 failed · 1 untested — NOT PROVEN
Three criteria pass in a real browser. One fails. One has no test at all. The merge gate exits 1.
[attach ledger screenshot or demo recording]

**3**
The failing one: notes vanish after a page reload. The failure is confirmed by replaying the recorded steps in a fresh browser with no model. Only model-free, replay-confirmed bugs count.
The untested one: export. The "tested" in the agent's message was not true.

**4**
How it works: criteria live in .okproof/142.md. Tests claim them by tag: [okproof:142.1]. The run builds a ledger per criterion. Untested, flaky and assertion-less tests never count as met. The unit of proof is the criterion, not the test.

**5**
It is an auditor that tries to disprove "done". Today: JUnit and CTRF ingest (Playwright, Jest, Vitest, pytest, Cypress, Go), weak-test lint, differential proof against the merge base, a revert check, evidence levels E0 to E4, an MCP server. Zero runtime deps.

**6**
Honest limits: the demo's agent and verifier are scripted, so it shows the pipeline and not model quality. The weak-test lint is a heuristic. Ledgers are not signed yet (roadmap). CODEOWNERS plus required review is the real control; okproof doctor checks it.

**7**
Try it: npx okproof init --agents --workflow --runner playwright
Or watch the demo: npm run demo (Node 22, Chrome, no API key).
https://github.com/okproof/okproof
Looking for pilot repos and independent reviewers. Tell me where "all met" would still be wrong.
