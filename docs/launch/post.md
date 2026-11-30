# Launch post

Long form (about 500 words). Placeholders in `{{double braces}}` are for the maintainer to fill in. Everything stated here matches the README and CHANGELOG at 0.3.0; if you wait for a later release, re-check the "real today" list. Nothing in this post is described as shipped unless it is in the 0.3.0 changelog.

**Before posting:** when this was written, `npm view okproof version` returned 0.2.0 and the v0.3.0 GitHub release had no assets, so 0.3.0 may not be published yet. The "real today" list below (differential proof, revert check, evidence levels, zero-token probes) is 0.3.0 content. Publish 0.3.0 through the release workflow first, then re-check `npm view okproof version` and that `npx okproof init` works from a clean directory.

---

**Title options**

- An agent said "done, 5/5". okproof found 1 failed and 1 untested.
- okproof: an auditor that tries to disprove "done" on agent-written pull requests
- What does "all acceptance criteria are implemented and tested" actually prove?

---

## An agent said "done, 5/5". okproof found 1 failed, 1 untested.

A coding agent finishes issue #101, "Team notes", and leaves this on the pull request:

> All 5 acceptance criteria are implemented and tested. Done.

CI is green. The message sounds right. Nothing in it is checked.

okproof checks it. It takes the five acceptance criteria from the issue, looks at which tests claim which criterion, and builds a ledger. Here is what it printed for that pull request:

```text
Agent says: Done (5/5)
okproof: 3 met · 1 failed · 1 untested — NOT PROVEN
```

Three criteria pass in a real browser. One fails: notes vanish after a page reload, and the failure is confirmed by replaying the recorded steps in a fresh browser with no model involved. The fifth criterion, export, has no test at all, so the "tested" in the agent's message was not true. The gate exits 1 and the merge is blocked.

### The idea

okproof is an auditor, not a test runner. It tries to disprove "done" instead of confirming it. A criterion is **met** only when a test tagged to it passed and, as far as okproof can tell, made a real assertion. Untested, flaky and assertion-less tests never count. The unit of proof is the acceptance criterion, not the test.

Concretely:

1. Criteria live in a proof file in the repo (`.okproof/142.md`).
2. Tests claim criteria by tag: `test('member upgrades [okproof:142.1]', ...)`.
3. A run produces a ledger: met, failed, unproven or untested per criterion, with an evidence level from E0 (claimed) to E4.
4. A gate (CLI or GitHub Action) fails the check until every criterion is met.

It works with Playwright Test directly and with any runner that writes JUnit XML or CTRF JSON: Jest, Vitest, pytest, Cypress, Go and others. It has no runtime dependencies.

### What is real today (0.4.0)

- Proof files, ledger, merge gate, PR comment, Playwright reporter, JUnit and CTRF ingest.
- A static lint for weak and unrelated tests (a heuristic: it catches the common empty and trivial assertions, not every trick).
- Differential proof: run the PR's tests on the merge base and on HEAD; a criterion that passes on both is not met.
- Revert check: revert each changed source file and see which criteria's tests notice.
- Evidence levels E0 to E4 on each criterion (E4 is attested only in the narrow case described in the README), zero-token probes (persistence, back-forward, double submit and more), a built-in Chrome driver, an MCP server, `okproof init` and `okproof doctor`.

### Not built yet (roadmap)

A hosted proof page, harvesting passing verifier runs into committed tests, Firefox and WebKit in the driver.

### Honest limits

- In the demo both the agent and the verifier are scripted. It shows how okproof treats a claim, not how well any model finds bugs.
- The verifier's Anthropic adapter is tested against a fake client only, not the live API.
- okproof does not judge whether a test is a *good* test. Ledgers are signed only if you turn on the Action's `attest` option. Someone with write access can still edit the criteria; CODEOWNERS and required review are the real control, and `okproof doctor` checks for them.

### Try it (30 seconds)

```bash
npx okproof init --agents --workflow --runner playwright
```

That creates `.okproof/` with an example proof file, a CI workflow, and the agent instructions. Edit the criteria, tag your tests, push. To watch the demo first (Node 22, Chrome, no API key):

```bash
git clone https://github.com/okproof/okproof && cd okproof
npm install && npm run demo
```

- Repo: https://github.com/okproof/okproof
- npm: https://www.npmjs.com/package/okproof
- Demo video: {{video-link}}

I would like pilots: if you have a repo where agents open pull requests and you can spare 15 minutes, see `docs/adoption.md`. Reviewers are wanted too, and `docs/maintainers.md` says plainly that there is currently one maintainer. The most useful feedback is "this check would not have caught X": {{issues-link}}.
