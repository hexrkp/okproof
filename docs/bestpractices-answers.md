# OpenSSF Best Practices (passing level): draft answers

Draft answers for the questionnaire at <https://www.bestpractices.dev>, derived from this repository at
okproof 0.3.0. **The maintainer must register the project, review every answer and submit it.** Nothing
here has been submitted. Criterion identifiers are from memory of the "passing" level; the form is the
authority, so match by the question text if an identifier differs.

Legend: **Met** (the repository shows it), **N/A** (explain), **Maintainer** (needs a decision, a setting or
a fact only the maintainer knows). Where the questionnaire asks for a justification URL, the paths below
are relative to <https://github.com/okproof/okproof/blob/main/>.

Honesty note: the project has one maintainer (see [maintainers.md](maintainers.md)). Where a criterion is
about review or multiple people, the answer says so rather than claiming more.

## Basics

| Criterion | Answer | Evidence |
| --- | --- | --- |
| description_good | Met | README.md opening paragraphs say what okproof does. |
| interact | Met | CONTRIBUTING.md (how to get, give feedback, contribute); GitHub issues and pull requests. |
| contribution | Met | CONTRIBUTING.md. |
| contribution_requirements | Met | CONTRIBUTING.md "What a good change looks like" (one change per PR, tests, zero runtime dependencies, linear-time parsing), "Acceptance checklist", DCO sign-off and CLA. |
| floss_license | Met | LICENSE (Apache-2.0). |
| floss_license_osi | Met | Apache-2.0 is OSI-approved. |
| license_location | Met | LICENSE at the repository root; `license` field in package.json. |
| documentation_basics | Met | README.md (install, quick start, usage), WHY.md, docs/trust.md, docs/stable-ids.md. |
| documentation_interface | Met | README.md documents the CLI commands, options, the GitHub Action inputs and the programmatic exports (`okproof`, `okproof/driver`, `okproof/verify`, `okproof/playwright`). |
| sites_https | Met | The repository, issue tracker and npm page are served over HTTPS. **Maintainer:** if you set a homepage, make it https. |
| discussion | Met | GitHub issues and pull requests are searchable, URL-addressable and need no proprietary client. GitHub Discussions is currently off (**Maintainer:** enable it if you want a second channel). |
| english | Met | All documentation and issues are in English. |
| maintained | Met | Releases 0.1.0 to 0.3.0 in November 2026 (CHANGELOG.md); the project is actively developed. **Maintainer:** answer for your own intent. |

## Change control

| Criterion | Answer | Evidence |
| --- | --- | --- |
| repo_public | Met | <https://github.com/okproof/okproof>. |
| repo_track | Met | git history with authors and dates. |
| repo_interim | Met | Work happens on branches and pull requests, visible before release. |
| repo_distributed | Met | git. |
| version_unique | Met | Each release has a unique version (package.json, git tags v0.1.0 to v0.3.0). |
| version_semver | Met | CHANGELOG.md states Semantic Versioning; README "Compatibility" says pre-1.0 minors may break APIs and the changelog says how. |
| version_tags | Met | git tags `v0.1.0`, `v0.2.0`, `v0.3.0` (and a moving `v0` tag for the Action). |
| release_notes | Met | CHANGELOG.md (Keep a Changelog format), one section per release. |
| release_notes_vulns | Met | No CVE-assigned vulnerability has been fixed so far; when one is, the changelog entry and the GitHub advisory will name the CVE (SECURITY.md promises credit in the advisory). **Maintainer:** confirm there is nothing to list. |

## Reporting

| Criterion | Answer | Evidence |
| --- | --- | --- |
| report_process | Met | CONTRIBUTING.md and the issue templates (`.github/ISSUE_TEMPLATE/`), SUPPORT.md. |
| report_tracker | Met | GitHub issues. |
| report_responses | Maintainer | The maintainer acknowledges bug reports; answer for your recent history (the criterion asks for a response to a majority of reports in the last 2 to 12 months). |
| enhancement_responses | Maintainer | Same, for enhancement requests. |
| report_archive | Met | GitHub issues are public and searchable. |
| vulnerability_report_process | Met | SECURITY.md. |
| vulnerability_report_private | Met | SECURITY.md: private reporting through GitHub Security Advisories ("Report a vulnerability"); `.github/ISSUE_TEMPLATE/config.yml` links to it. |
| vulnerability_report_response | Met | SECURITY.md: acknowledgement within 3 working days (the criterion asks for 14 days or less), status update within 10. **Maintainer:** confirm you can keep this. |

## Quality

| Criterion | Answer | Evidence |
| --- | --- | --- |
| build | Met | `npm run build` (tsc). |
| build_common_tools | Met | npm and TypeScript. |
| build_floss_tools | Met | Node.js, npm and TypeScript are FLOSS. |
| test | Met | `npm test` runs the project's own automated suite (`test/*.test.ts`, via `scripts/test.mjs`), including property-based tests (fast-check, dev dependency only). |
| test_invocation | Met | `npm test`, documented in CONTRIBUTING.md "Development setup". |
| test_most | Maintainer | The suite covers the CLI, parsers, ledger, gate, lint, driver, probes and the demo. **Maintainer:** this criterion is about branch or statement coverage of most of the code; attest only if you are comfortable (no coverage tool is configured). |
| test_continuous_integration | Met | `.github/workflows/ci.yml` runs the tests on Ubuntu (Node 20 and 22) and Windows (Node 22) for every pull request and push to main. |
| test_policy | Met | CONTRIBUTING.md: "A test for every behaviour change" and the acceptance checklist. |
| tests_are_added | Met | Recent changes add tests alongside code (see `git log`). **Maintainer:** spot-check the last few pull requests before answering. |
| tests_documented_added | Met | CONTRIBUTING.md and `.github/pull_request_template.md` ask for a test. |
| warnings | Met | `tsc` is the compiler and linter (`tsconfig.json` has `"strict": true`). CodeQL also runs. |
| warnings_fixed | Met | CONTRIBUTING.md and CodeQL practice: alerts are fixed or dismissed with a recorded reason. |
| warnings_strict | N/A or Met | This criterion is only suggested at the passing level; mark as you prefer. |

## Security

| Criterion | Answer | Evidence |
| --- | --- | --- |
| know_secure_design | Maintainer | The design principles (least privilege, minimal attack surface through zero runtime dependencies, linear-time parsing with no `RegExp` built from input, read-only workflow permissions, `persist-credentials: false` on the release checkout, pinned action SHAs) are in CONTRIBUTING.md and the workflows. The criterion asks you to attest that at least one primary developer knows secure design; that is your statement to make. |
| know_common_errors | Maintainer | Same: attest. Supporting material: AUDIT.md and AUDIT-0.1.0.md, CodeQL, the ReDoS tests (`test/redos.test.ts`), the path-containment checks. |
| crypto_published | N/A | okproof implements no cryptography of its own; it uses Node's built-in `node:crypto` for SHA-256 hashes. |
| crypto_call, crypto_floss, crypto_keylength, crypto_working, crypto_weaknesses, crypto_pfs, crypto_password_storage, crypto_random | N/A | No cryptographic functionality beyond hashing, no password storage, no key exchange, no random secrets. |
| delivery_mitm | Met | Releases are delivered through npm over HTTPS and GitHub over HTTPS; npm packages carry a provenance attestation (RELEASING.md, `publishConfig.provenance`). |
| delivery_unsigned | Met | No hash is retrieved over plain HTTP. |
| vulnerabilities_fixed_60_days | Met | No known unpatched public vulnerabilities. **Maintainer:** confirm against Dependabot alerts and open code-scanning alerts. |
| vulnerabilities_critical_fixed | Met | As above. |
| no_leaked_credentials | Met | No credentials in the repository; secret scanning and push protection are enabled (verified read-only through the GitHub API when this was written); the release token lives in the protected `npm` environment (RELEASING.md). |

## Analysis

| Criterion | Answer | Evidence |
| --- | --- | --- |
| static_analysis | Met | CodeQL for JavaScript/TypeScript, `.github/workflows/codeql.yml` (on pull requests, on main, and weekly). |
| static_analysis_common_vulnerabilities | Met | CodeQL's default security queries. |
| static_analysis_fixed | Met | Alerts are triaged per CONTRIBUTING.md. **Maintainer:** check the Security tab has no open medium-or-higher alerts. |
| static_analysis_often | Met | Every pull request, push to main, and a weekly schedule. |
| dynamic_analysis | Suggested | Not claimed. The test suite includes fuzz-style and property-based tests (`test/fuzz.test.ts`, `test/redos.test.ts`) but no dedicated dynamic-analysis tool. |
| dynamic_analysis_unsafe | N/A | The code is TypeScript (memory-safe); no C or C++ of its own. |

## Supply chain and signing evidence (not criteria at passing level, useful in the form)

- Releases are cut only by `.github/workflows/release.yml`, with npm provenance and a build-provenance attestation for the tarball, attached to the GitHub release as `okproof-<version>.intoto.jsonl` (RELEASING.md).
- GitHub Actions are pinned to commit SHAs; Dependabot updates npm and Actions weekly (`.github/dependabot.yml`); the dependency-review workflow blocks vulnerable or incompatible dependencies.
- The OpenSSF Scorecard workflow publishes results (`.github/workflows/scorecard.yml`).
- Zero runtime dependencies (package.json).
- Commits require a DCO sign-off, checked by `.github/workflows/dco.yml`.

## Maintainer to-do before submitting

1. Register the project at <https://www.bestpractices.dev> with the GitHub login that owns the repository, and note the numeric project id.
2. Walk the form with this file open and change anything that is not true for you today.
3. Check the real state behind each "Maintainer" row: recent issue responses, open code-scanning and Dependabot alerts, any CVEs.
4. Once the badge shows at least "passing", uncomment the commented badge line in README.md and replace `NNNN` with the project id.
5. Do not claim the silver or gold level yet: they need, among other things, two unassociated significant contributors and independent review, which the project does not have (see [maintainers.md](maintainers.md)).
