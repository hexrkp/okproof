# GitHub settings for the maintainer

None of this is applied by the docs branch. Run or click each item yourself.
Commands assume the GitHub CLI is logged in as the repo owner.

## Homepage, description and topics

Settings, General, or:

```bash
gh repo edit okproof/okproof \
  --description "Prove a pull request meets its acceptance criteria, criterion by criterion." \
  --homepage "https://okproof.github.io/okproof/"
```

Topics (at most 20; lowercase letters, numbers and hyphens, 50 characters each).
These 20 are accurate for the repo:

```bash
for t in acceptance-criteria definition-of-done ai-agents coding-agents mcp mcp-server \
  model-context-protocol github-action junit ctrf playwright pull-request quality-gate \
  test-traceability testing ci typescript claude-code agent-skills code-review; do
  gh repo edit okproof/okproof --add-topic "$t"
done
```

Existing topics stay; the limit is 20 in total, so check the count in the repo
sidebar afterwards and remove any extras with `--remove-topic`.

## Social preview image

Settings, General, Social preview, Upload an image. This is web-UI only (no API).
Use 1280 x 640 px, PNG or JPG under 1 MB, with the name and the one-line tagline
in large text and a safe margin of about 40 px. Without it, GitHub shows a
generated card. The growth branch adds assets; reuse one of those if suitable.

## Pages

Settings, Pages, Build and deployment, Source: **GitHub Actions**. Or:

```bash
gh api -X POST repos/okproof/okproof/pages -f build_type=workflow
```

Then run the workflow once: Actions, "Docs site", Run workflow (it also runs on
pushes to `main` that touch the docs). The first deployment may ask you to approve
the `github-pages` environment. The site appears at
https://okproof.github.io/okproof/.

## Discussions

```bash
gh repo edit okproof/okproof --enable-discussions
```

Suggested categories (Settings, General, Features, Discussions, Set up; or the
Discussions tab, edit categories):

| Category | Format | Purpose |
| --- | --- | --- |
| Announcements | Announcement | Releases and changes; maintainers only |
| Q&A | Question and answer | "How do I gate my Jest repo?" |
| Ideas | Open-ended | Feature proposals before they become issues |
| Show and tell | Open-ended | How you wired okproof into a project |
| General | Open-ended | Everything else |

Welcome post (title: "Welcome to okproof discussions"; pin it):

> okproof checks a pull request against the acceptance criteria in its issue and
> fails the merge check until each one is backed by a passing test.
>
> Ask questions in Q&A, argue for features in Ideas, and show how you use it in
> Show and tell. Bugs go in Issues (please include the okproof version and
> `okproof doctor` output). Security problems go through the private process in
> SECURITY.md, not here.
>
> I am the maintainer and read everything; replies may take a few days.

## Pin the repo on your profile

github.com/okproof, Customize your pins, tick okproof. Pin it first.

## Releases: asset naming tip

- Attach the exact npm tarball (`npm pack` output, `okproof-<version>.tgz`) and a `SHA256SUMS` file, so a release page has something verifiable beyond source archives.
- Keep names stable and versioned (`okproof-0.4.0.tgz`), never `latest` or `build`.
- Start release notes with a one-sentence summary, then paste the matching CHANGELOG section. Search engines and GitHub's own search index release notes.
- Tick **Publish this Action to the GitHub Marketplace** on the release (see `directories.md`).
- Keep moving the `v0` tag with the release workflow so `uses: okproof/okproof@v0` stays current.

## Repository hygiene that helps discovery

- Keep the default branch README's first screen current (what, why, for whom, how).
- Keep `CITATION.cff` version in step with releases; GitHub's "Cite this repository" reads it.
- Keep the Community Standards checklist (Insights, Community Standards) green: license, code of conduct, contributing, security policy, issue templates.
- Label a handful of issues `good first issue` and `help wanted` only when they are real and well described.
