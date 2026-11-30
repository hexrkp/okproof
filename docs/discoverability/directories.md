# Where to list okproof

Drafts for manual submissions. Nothing here is submitted for you. Rules for all of
them:

- Submit only where okproof fits the directory's stated scope, once, and follow
  the directory's own contribution guide (they change; read it first).
- Say you are the author. Do not ask friends to upvote, star or review, and do
  not post the same text in many places on one day.
- Describe what okproof does and what it does not do. The honest limits are part
  of the pitch: it does not run tests, its assertion check is a heuristic, and
  ledgers are not signed.
- Do not name or compare other products.

Reusable text, used below:

- **Title:** okproof
- **Short (under 80 chars):** Prove a pull request meets its acceptance criteria.
- **One line:** Checks a pull request against the acceptance criteria in its issue, criterion by criterion, and fails the merge check until each one is backed by a passing test.
- **Long:** okproof compares a pull request with the acceptance criteria in its issue. The criteria go in a proof file in the repo, tests claim them by tag, and the run ends with a ledger that marks each criterion met, failed, unproven or untested. A GitHub Action posts the ledger on the pull request and gates the merge. It works with Playwright Test and any runner that writes JUnit XML or CTRF JSON, and it has no runtime dependencies. For coding agents it ships an MCP server and a skill so an agent can check the definition of done before it says a task is finished. Limits: okproof does not run your tests or judge whether a test is good, its assertion check is a heuristic, and ledgers are not signed; CODEOWNERS plus required review is the real control.
- **Tags:** acceptance-criteria, definition-of-done, ai-agents, coding-agents, mcp, github-action, junit, playwright, pull-request, quality-gate, testing, ci

## 1. GitHub Marketplace (the Action)

Why: people searching "GitHub Action acceptance criteria" land here.

Ready to paste:

- **Name:** must be unique across Marketplace. `okproof` is in `action.yml`; search the Marketplace first. If taken, change `name:` in `action.yml` (for example `okproof: acceptance criteria gate`) before publishing.
- **Description (action.yml `description`):** Prove a pull request meets its acceptance criteria, criterion by criterion.
- **Categories (pick up to two):** Continuous integration; Testing (or Code quality, whichever is offered).
- **Icon and color:** already set (`check-circle`, `green`).
- **README:** the repo README is shown; its first screen already says what, why and for whom.

Maintainer steps:

1. Account: two-factor authentication on, and accept the GitHub Marketplace Developer Agreement (the release form links to it the first time).
2. The repo must be public with `action.yml` in the root and no other action file in the root.
3. Draft a new release (or edit the latest release) on the repo, tick **Publish this Action to the GitHub Marketplace**, choose the categories, and publish. This is a web-UI step.
4. After the first listing, later releases update it automatically when the box stays ticked.

## 2. MCP registries and directories

Why: `okproof mcp` is a stdio MCP server; agent users browse these.

Ready to paste:

- **Name:** okproof
- **Description:** MCP server that lets a coding agent check a repo's definition of done: list acceptance criteria and test tags, ingest JUnit results, lint tests, and report which criteria are proven.
- **Tools:** `okproof_criteria`, `okproof_status`, `okproof_ingest_junit`, `okproof_lint`, `okproof_add_criterion`
- **Install / run command:** `npx okproof mcp` (stdio, Node.js 20 or later)
- **Client config snippet:**

  ```json
  { "mcpServers": { "okproof": { "command": "npx", "args": ["okproof", "mcp"] } } }
  ```

- **Repository:** https://github.com/okproof/okproof
- **License:** Apache-2.0
- **Tags:** mcp, model-context-protocol, coding-agents, testing, acceptance-criteria

Where, and what the maintainer does:

- **Official MCP Registry.** It publishes metadata, not code: a `server.json` describing the server and pointing at the npm package. As far as I know the file carries a `$schema` URL, a namespaced `name` (for GitHub-based auth, `io.github.<owner>/<server>`), `description`, `version`, `repository`, and a `packages` list entry with `registryType: "npm"`, the package `identifier`, `version` and a stdio `transport`. For npm packages the registry verifies ownership through an `mcpName` field in `package.json` that must match the registry name. The publisher is the `mcp-publisher` CLI (login with GitHub, then publish). I have not added a `server.json` or `mcpName` to this repo because I cannot confirm the current schema from here and `package.json` version changes belong to the release branch. Before submitting, read the registry's current quickstart, generate `server.json` with the CLI's own `init`, then add `mcpName` in the release that publishes it. The `mcpName` must be in the published npm tarball, so it needs a new npm release.
- **Community lists and directories (pull request or web form).** Look for the maintained "awesome" MCP server lists on GitHub and the MCP server directories that accept web submissions. Each has its own format (usually one line per server in a category such as "Developer Tools" or "Testing"). Use the One line text. Open one pull request per list.
- **Client directories.** Some agent clients keep their own connector or plugin directories with a review process. Submit only if okproof's scope matches and you accept their review terms.

## 3. Skill and plugin directories for coding agents

Why: the repo ships `skills/okproof/SKILL.md` and `okproof init --agents` copies it into `.claude/skills/`.

Ready to paste:

- **Skill name:** okproof
- **Description:** Use before telling the user a coding task is done, whenever the repo has an .okproof/ folder of proof files. Checks that each acceptance criterion is backed by a passing tagged test and lists what is still unproven.
- **Install:** `npx okproof init --agents` (copies the skill, adds an `AGENTS.md`/`CLAUDE.md` section and the MCP entry)
- **Source path:** `skills/okproof/SKILL.md` in https://github.com/okproof/okproof
- **Tags:** agent-skills, claude-code, coding-agents, definition-of-done

Maintainer steps: for each skills or plugin directory you find, read its submission rules (some index any public repo that has a `SKILL.md`, which needs no action beyond the topics in `github-settings.md`; others take a pull request or a form). Submit the skill path, not just the repo. Frontmatter is valid: `name` and `description` only.

## 4. Awesome-lists and curated lists

Candidates to check (confirm each exists, is maintained and accepts your category before opening anything):

| Topic | What to look for | Suggested one-line entry |
| --- | --- | --- |
| GitHub Actions | A maintained "awesome actions" list with a testing or quality section | `okproof`: gate a pull request on its issue's acceptance criteria. |
| Testing | A list of testing tools with a "test management" or "traceability" section | `okproof`: trace acceptance criteria to passing tests and fail CI when one is unproven. |
| CI/CD | A list with a "quality gates" section | `okproof`: merge gate that needs every acceptance criterion proven. |
| AI coding agents | Lists of agent tooling, skills or MCP servers | `okproof`: an MCP server and skill that let a coding agent check the definition of done. |
| Playwright / JUnit tooling | Ecosystem lists for those runners | `okproof`: criterion-level ledger from Playwright or JUnit results. |

Pull request title: `Add okproof`. Body: one line what it is, the repo link, that you are the author, and why it fits this list's scope. Keep to the list's alphabetical or category order and entry format.

## 5. Package registry README tips

- **npm** shows the README from the published tarball, so README changes reach npmjs.com only after a release. The first screen should answer what, why, for whom and how; it does now. `keywords` and `homepage` are in `package.json`.
- Badges that link to the package page help trust; keep them truthful (build, license, version).
- Keep the description in `package.json` under about 160 characters; it is the search snippet.
- A short code block near the top (`npx okproof init ...`) is the most copied thing.
- If the repo is also published to other registries later, reuse the same Short and One line text so the pages agree.

## 6. Search engines and AI search

- Submit `https://okproof.github.io/okproof/sitemap.xml` in Google Search Console and Bing Webmaster Tools after the Pages site is live. Verification by DNS or an HTML file is a manual step; GitHub Pages cannot do server-side meta tags, so use the HTML-file method and add the file to `site/`.
- `llms.txt` and `llms-full.txt` are in the repo root and linked from the site home page. No registration exists for them; AI tools that read them fetch them directly.
- Write for people first: the pages should answer a question someone actually has (see `search-keywords.md`).
