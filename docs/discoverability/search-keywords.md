# Search phrases and where they land

People rarely search for "okproof". They search for the problem. Each phrase below
is something a developer could type, mapped to the page that should answer it.
Use the phrases naturally in headings and first paragraphs; do not repeat them to
game ranking.

| Phrase | Intent | Target | Where it is answered |
| --- | --- | --- | --- |
| acceptance criteria per pull request | check a PR against its issue | Home, README intro | "okproof checks a pull request against the acceptance criteria in its issue" |
| definition of done CI gate | enforce done in CI | Home, [Reference: GitHub Action](https://okproof.github.io/okproof/reference.html#github-action) | merge gate that fails until every criterion is met |
| verify AI agent pull requests | trust agent-written code | Home, [Why](https://okproof.github.io/okproof/why.html) | "an auditor that tries to disprove done" |
| coding agent says it's done but tests missing | catch false completion | [Why](https://okproof.github.io/okproof/why.html), README "See it in action" | the 5/5 versus 3 met example |
| trace acceptance criteria to tests | traceability | [Reference: write a proof file](https://okproof.github.io/okproof/reference.html#1-write-a-proof-file) | `[okproof:<id>]` tags in test titles |
| requirements traceability matrix from CI | traceability report | Reference: build the ledger | the ledger table and JSON |
| fail CI if acceptance criteria not tested | gate | Reference: GitHub Action | `gate` input, check fails |
| junit xml acceptance criteria | runner-agnostic | Reference: Works with | table of runners and reporter flags |
| playwright acceptance criteria report | Playwright users | Reference: Works with, Playwright reporter | reporter setup |
| MCP server definition of done | agent tooling | [Reference: Use with coding agents](https://okproof.github.io/okproof/reference.html#use-with-coding-agents) | tools list and `.mcp.json` snippet |
| claude code skill check tests before done | agent tooling | same, plus `skills/okproof/SKILL.md` | the skill loop |
| agent wrote tests that assert nothing | weak-test detection | Reference: Weak and unrelated tests | `okproof lint` |
| does the PR's change make the test pass | differential testing | Reference: Differential proof | `okproof diff` |
| are my tests covering the code change | coverage by change | Reference: Revert check | `okproof revert-check` |
| stable ids acceptance criteria tests | maintenance | [Stable ids](https://okproof.github.io/okproof/stable-ids.html) | `{#id}` prefixes |
| can I trust CI ledger / who can forge it | security review | [Trust model](https://okproof.github.io/okproof/trust.html) | CODEOWNERS and required review |
| cite okproof | academic and write-ups | CITATION.cff, README "Cite" | GitHub "Cite this repository" |

## Gaps worth writing (only if you have something true to say)

- A short "Prove an agent's pull request in 5 minutes" walkthrough using the demo (`npm run demo`, no API key).
- A "Gate a Jest, Vitest or pytest repo" page per runner, with the exact workflow. The README table covers the flags; a page per runner would match more specific searches.
- A "What okproof does not do" page. Honest limits convert better than claims and answer "is it reliable" searches.

## Titles and descriptions

Keep page titles under about 60 characters and descriptions under about 160, one
per page, each different. The site build (`scripts/build-site.mjs`) sets them;
edit the `TITLES` and `DESCRIPTIONS` maps there.

Check what people actually land on in Search Console (Performance, Queries) after a
few weeks, and rewrite headings to match real queries rather than guesses.
