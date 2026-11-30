# Audit: enhancement research of 25 Nov 2026

Status of every finding (B-xx) and proposal (E-xx) in the research report, which was
written against 0.2.0. Each item was checked against the code of 0.3.0 before it was
marked. Three parallel branches off `release/0.3.0` own different items:

- `chore/research-supply` (this branch): supply chain, attestation, sync provenance, report, test infrastructure, docs and governance.
- `fix/research-security` (tip `71fedde`): replay, MCP, comment, gate and verifier items.
- `feat/research-ingest` (tip `b65ed7a`): ingest, flaky policy, checks, explain and suggest.

"Fixed in branch X" means the commit exists on that branch; it reaches a release only when
that branch is merged. Commit ids for the other two branches were read from `git log`, not
re-tested here.

Not assigned to any branch this round: B-11, E-12 (runner and language guides beyond the
fixtures), the Stryker part of E-16.

## Findings

| ID | Status | Evidence |
| --- | --- | --- |
| B-01 replay can send auth headers to any host | fixed in `fix/research-security` | `b72c6a4` (origin-locked replay, headers scoped to the app origin) |
| B-02 comment and `proven` output disagree with the Gate step | fixed in `fix/research-security` | `17423ca` (one verdict everywhere) |
| B-03 `okproof_add_criterion` writes before validating | fixed in `fix/research-security` | `c306f0b` |
| B-04 comments and CDATA parsed as testcases | already fixed in 0.3.0 | `src/junit.ts:171-180` (comments, CDATA skipped); test `B-04` in `test/runner-fixtures.test.ts`; fuzz with comments and CDATA in the same file (this branch) |
| B-05 crash on a large numeric reference; hex not decoded | already fixed in 0.3.0 | `src/junit.ts:38-43`; test `B-05` in `test/runner-fixtures.test.ts` |
| B-06 single-quoted attributes ignored | already fixed in 0.3.0 | `src/junit.ts:109`; test `B-06` in `test/runner-fixtures.test.ts` |
| B-07 lint can mark a good test weak (substring match) | fixed in `fix/research-security` | `8286a76` |
| B-08 assertion heuristic matches `assertions` variable | fixed in `fix/research-security` | `8286a76` |
| B-09 `verify` has no `--check-links` or token budget | partly fixed in 0.3.0 (`--budget-tokens`, `src/cli.ts:164`); `--check-links` fixed in `fix/research-security` | `96b9a2a` |
| B-10 comment marker matched for any author | fixed in `fix/research-security` | `840893e` |
| B-11 two proof files for one issue overwrite a ledger | not assigned this round | The gate rejects duplicates (`src/gate.ts`), so it is confusing, not unsafe |
| B-12 `@v0` is mutable | fixed in this branch | `init --workflow` writes `okproof/okproof@<full sha> # vX.Y.Z` when the release stamped its commit (`src/release-info.ts`, `scripts/stamp-release.mjs`, `release.yml`); otherwise `@v0` with a comment to pin; README "Pin the Action by commit SHA"; tests in `test/supply-chain.test.ts` |
| B-13 Action builds from source on every run | fixed in this branch | `runtime: published` (default) installs the exact version, runs `npm audit signatures`, uses that copy (`scripts/action-runtime.mjs`); `runtime: source` keeps the old path (self-test uses it) |
| B-14 `engines` cannot express Node 22 for the driver | partly fixed in `fix/research-security` (clear runtime message, `96b9a2a`); `engines` itself cannot express it | documented in the README |
| B-15 duplicated sentence in WHY.md | fixed in this branch | commit "Fix doc drift" |
| B-16 stale `v0` line in AUDIT.md | fixed in this branch | same commit |
| B-17 CLA phrase differs; no check | already fixed in `release/0.3.0` (one sentence in CONTRIBUTING.md and CLA.md, lawyer-review note kept); the check workflow is fixed in this branch | `.github/workflows/cla-check.yml`, `scripts/cla-check.mjs`, `test/cla-check.test.ts` |
| B-18 test title says four tools | fixed in this branch | `test/mcp-protocol.test.ts` |
| B-19 `results` input and step name say JUnit only | already fixed in 0.3.0 | `action.yml:10` ("JUnit XML or CTRF JSON"), step "Build ledgers from test results" (`action.yml:230`) |
| B-20 Cypress `mochaFile` overwritten per spec | fixed in this branch (docs) | README Cypress row: per-spec `[hash]` files and how to combine them; multi-file ingest is not in this release |
| B-21 refutations vanish in CI | fixed in `fix/research-security` | `08fc168` (`gate --replays`, `--require-replays`) |

## Proposals

| ID | Status | Evidence |
| --- | --- | --- |
| E-1 one gate verdict | fixed in `fix/research-security` | `17423ca` |
| E-2 origin-locked replay, header scoping | fixed in `fix/research-security` | `b72c6a4` |
| E-3 multi-file, sharded ingest | fixed in `feat/research-ingest` | `eb3bbfa` |
| E-4 Checks API output | fixed in `feat/research-ingest` | `35c61c8` |
| E-5 evidence levels E0-E4 | already in 0.3.0 | `src/evidence.ts`, `src/ledger.ts`, CHANGELOG 0.3.0 |
| E-6 signed ledgers | fixed in this branch | `attest: true`, `src/attestation.ts`, `scripts/action-attest.mjs`, `okproof attestation verify`, README "Signed ledgers". `actions/attest` pinned at v4.2.2 (the research asked for v1/v2; v4.2.2 was the latest tag). Not exercised against the real signing service from here: the first release run will be the first real signature. A valid attestation proves provenance, not a pass: stated in the README and enforced by `verify` |
| E-7 run the Action from the attested package | fixed in this branch | see B-13. Deviation: it installs once into a temp folder and runs that audited copy, instead of `npx`, so the bytes that were verified are the bytes that run |
| E-8 two-way sync with drift detection | fixed in this branch for provenance and drift cause (`src/provenance.ts`, `src/sync.ts`, `test/provenance.test.ts`). Deferred: `sync --push` (needs `issues: write`), and a text hash in the tag (`[okproof:142.3#a1b2]`, touches the tag grammar). Positional re-pointing: the gate already marks a committed ledger STALE when text under an id changed (`staleness`, `src/gate.ts`; test in `test/provenance.test.ts`); a `--results` gate rebuilds its ledger and cannot see it, so stable ids are now the headline recommendation | |
| E-9 test-to-criterion suggestions | fixed in `feat/research-ingest` | `bfb39a0` (`okproof suggest`) |
| E-10 coverage and mutation evidence | partly in 0.3.0 (`revert-check`); `--mutate` deferred | `docs/mutation-and-revert-check.md` gives the reasons: a mutation engine per language, run time, noisy scores |
| E-11 flaky policy | fixed in `feat/research-ingest` | `6665aa1` (flaky verdict, quarantine) |
| E-12 runner and language guides | partly: ten runner-shaped fixtures (this branch); Java, Kotlin and C# lint in `feat/research-ingest` (`bfb39a0`). Per-runner tagging recipes (pytest ids, JUnit 5 `@DisplayName`, .NET) not written: not assigned this round | |
| E-13 IDE integration | deferred as a separate package | `docs/editor-integration.md` says how an editor reads ledgers and `explain --json` (`explain` exists on `feat/research-ingest`, not in a release) |
| E-14 dashboards and trends | fixed in this branch | `okproof report`, ledger artifact upload (`upload-ledgers`); a hosted page stays roadmap |
| E-15 agent loop hardening | (a) and (b) already in 0.3.0 (strict relevance, `--max-claims`); (c) to (f) fixed in `fix/research-security` | `c306f0b` |
| E-16 parser and test hardening | tokenizer (B-04/05/06) already in 0.3.0; this branch adds the fuzz generator with entities, comments and CDATA, ten runner-shaped fixtures (`test/fixtures/runners`, one real capture, the rest hand-built in each runner's documented format, labelled so), and an informational coverage run (`node --experimental-test-coverage`, no threshold, Node 22 CI step). Deferred: a mutation tool on `ledger`, `gate` and `junit` (a new dev dependency; see E-10); a c8 threshold (the built-in report was chosen so there is no dependency) | |
| E-17 verifier cost and safety | fixed in `fix/research-security` | `96b9a2a` |
| E-18 refutations persist in CI | fixed in `fix/research-security` | `08fc168` |

## Section 5 items

| Item | Status |
| --- | --- |
| 5.4 never use `pull_request_target`; fork PR behaviour | fixed in this branch: README "Fork pull requests"; a test asserts no workflow here uses `pull_request_target` |
| 5.4 results provenance (a committed results file is trusted) | not assigned this round; acknowledged in `AUDIT-0.1.0.md` and the Action warns when no results input is given |
| 5.5 `init` writes unpinned `npx okproof` | fixed in this branch: `.mcp.json` and the AGENTS/CLAUDE snippet use `okproof@<exact version>` |
| 5.5 `init` workflow pins the other actions by SHA but not okproof | fixed (B-12) |
| Dependabot PRs #14 to #18 | the pins are applied in this branch: checkout v7.0.1, setup-node v7.1.0, codeql-action v4.39.4, dependency-review-action v5.0.1, resolved by tag through read-only API calls. These major bumps (checkout 4 to 7, setup-node 4 to 7, codeql 3 to 4) were not exercised in CI from here; the first run on the pull request is the test |

## Not verified from here

- The published path of the Action (`npm audit signatures` against the registry) and the signing step cannot run offline. The logic is tested with a recording fake (`test/supply-chain.test.ts`, `test/report-attest.test.ts`), and `scripts/pack-smoke.mjs` runs the Action helper scripts against the packed `dist`.
- No Action workflow was run on GitHub in this work.
