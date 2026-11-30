# Measuring discovery

Look once a week, at the same time, and write the numbers in a note. Trends over
weeks matter; single days do not. None of these numbers say whether okproof is
good, only whether people are finding and trying it.

## GitHub (repo, Insights tab)

Traffic needs push access and keeps only the last 14 days, so record it weekly.

| Where | What to read | How to read it |
| --- | --- | --- |
| Insights, Traffic: Visitors | Unique visitors, views | Unique visitors is the number to track. A spike after a post that fades in two days is normal. |
| Insights, Traffic: Referring sites | Where visits come from | Tells you which listing or post works. Search engines showing up means the docs are being found. |
| Insights, Traffic: Popular content | Which pages are read | If the README dominates and docs pages do not, the site is not pulling traffic yet. |
| Insights, Traffic: Git clones | Clones and unique cloners | Includes bots, CI runs, mirrors and security scanners. Treat as an upper bound on interest, never as users. Your own CI also counts. |
| Insights, Community Standards | Checklist | Should be fully green. |
| Insights, Dependency graph, Dependents | Repos that depend on okproof | The strongest real-use signal on GitHub, but it only counts repos that declare the npm dependency or the Action in a public workflow. |
| Stars (repo header) and Stargazers page | New stars over time | A weak, slow signal. Do not chase it; the star count is not a measure of quality or use. |
| Issues and Discussions | Questions from strangers | A stranger's question or bug report is worth more than a hundred views. |

Also search GitHub code for `okproof/okproof@v0` (and `okproof` in `package.json`)
now and then to see public workflows that use the Action. It is read-only and
tells you who actually adopted it.

## npm

- Package page (npmjs.com/package/okproof): weekly downloads graph.
- `npm-stat` (the repo README already links it) for daily and per-version downloads.
- The downloads API: `https://api.npmjs.org/downloads/point/last-week/okproof`.

Reading npm numbers: downloads include CI installs, mirrors, registries syncing
and scanners, so a handful of downloads per day with no GitHub activity is mostly
automation. What is informative is the shape: steady growth after a release or a
listing, which version people use (old versions in use means upgrade friction),
and whether downloads track the Dependents count.

## Search (after the site is live)

- Google Search Console and Bing Webmaster Tools, Performance: impressions, clicks and the queries that triggered them. Impressions without clicks mean the title and description need rewriting; queries you did not expect show what people think the tool is for. Feed these back into `search-keywords.md`.
- Check that `site:okproof.github.io/okproof` shows the pages and that the sitemap was read without errors.

## What counts as a good week

Realistically, small numbers. Better signs than raw counts:

1. A stranger opens an issue or discussion.
2. A new public repo uses the Action.
3. A referring site you did not post on appears.
4. A query you wrote a page for starts producing clicks.

Avoid: buying stars, swapping stars, asking for upvotes, or counting clones as users.
