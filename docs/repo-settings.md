# Repository settings (maintainer runs these)

Nothing here is applied by the repository itself. Run the commands as a repository admin after `gh auth login`.

## Description, website and topics

**About (description).** Keep what is there; it is accurate:

> Your agent says it's done. okproof proves it, criterion by criterion. Works with Playwright, JUnit, CTRF and any runner; zero dependencies.

**Website.** Currently empty. Until there is a docs site, use the npm page:
`https://www.npmjs.com/package/okproof`.

**Topics.** GitHub allows up to 20. Already set: `acceptance-criteria`, `acceptance-testing`, `ai-agents`, `e2e`,
`junit`, `mcp`, `okproof`, `playwright`, `testing`. Suggested full list:

```text
acceptance-criteria  acceptance-testing  ai-agents  ai-coding-agents  code-review
e2e  github-actions  junit  mcp  merge-gate  okproof
playwright  pull-request  quality-assurance  test-automation  testing  typescript  zero-dependencies
```

One command sets the description, the website and every topic. `--add-topic` only adds, so existing topics stay:

```bash
gh repo edit okproof/okproof \
  --description "Your agent says it's done. okproof proves it, criterion by criterion. Works with Playwright, JUnit, CTRF and any runner; zero dependencies." \
  --homepage "https://www.npmjs.com/package/okproof" \
  --add-topic ai-coding-agents --add-topic code-review --add-topic github-actions \
  --add-topic merge-gate --add-topic pull-request --add-topic quality-assurance \
  --add-topic test-automation --add-topic typescript --add-topic zero-dependencies
```

PowerShell (same command, one line):

```powershell
gh repo edit okproof/okproof --description "Your agent says it's done. okproof proves it, criterion by criterion. Works with Playwright, JUnit, CTRF and any runner; zero dependencies." --homepage "https://www.npmjs.com/package/okproof" --add-topic ai-coding-agents --add-topic code-review --add-topic github-actions --add-topic merge-gate --add-topic pull-request --add-topic quality-assurance --add-topic test-automation --add-topic typescript --add-topic zero-dependencies
```

Check afterwards: `gh api repos/okproof/okproof --jq '.topics'`.

## Social preview image

GitHub has no API for this. Upload `docs/assets/social-preview.png` (1280x640) by hand:
Settings, General, Social preview, Edit, Upload an image. To regenerate it, see
[assets/README.md](assets/README.md).

## Branch protection ruleset

Run `scripts/apply-rulesets.ps1 -DryRun` and read the output, then without `-DryRun`. It updates the existing
"Protect main" ruleset (it already requires a PR, the checks, resolved conversations, linear history and blocks
force-push and deletion) so that it also requires the dependency-review and Action self-test checks, and makes
the review count and code-owner review parameters. Default approvals are 1, approved by the other CODEOWNERS account;
see [maintainers.md](maintainers.md).

## Starter issues

`scripts/create-issues.ps1 -DryRun`, then without `-DryRun`. It creates the six issues in
[good-first-issues.md](good-first-issues.md) and the `good first issue` and `help wanted` labels if missing.

## Other settings worth checking

- Settings, General, Features: Discussions off today. Turn on only if you will answer there.
- Settings, Code security: private vulnerability reporting must be on (SECURITY.md depends on it); secret scanning and push protection were already on when this was written.
- Settings, Environments: the `npm` environment with a required reviewer (RELEASING.md).
- Register for the OpenSSF Best Practices badge: [bestpractices-answers.md](bestpractices-answers.md).
