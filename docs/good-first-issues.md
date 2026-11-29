# Good first issues

Six starter tasks drawn from real gaps in the repository. Each one is small, has acceptance
criteria you can tick off, and names the files to touch. `scripts/create-issues.ps1` turns every
`## N. Title` section below into a GitHub issue labelled `good first issue` and `help wanted`
(the maintainer runs it), so keep that heading format if you edit this file.

Before you start any of them, read [CONTRIBUTING.md](../CONTRIBUTING.md): sign off your commits
(`git commit -s`), add the CLA phrase to your first pull request, and add a line under
"Unreleased" in the changelog.

## 1. Add an RSpec recipe to the "Works with" table

**Why.** okproof reads JUnit XML from any runner, but the README only lists seven. Ruby projects
have no recipe, so nobody can tell whether `[okproof:<id>]` survives their reporter.

**Acceptance criteria**

- [ ] A new row in the README "Works with" table gives the reporter flag that writes JUnit XML for RSpec and the `okproof ingest` command.
- [ ] You ran it on a small real RSpec suite and confirmed the tag in the example description appears in the `testcase` name of the XML (paste the XML snippet in the pull request).
- [ ] The README shows how to write a tagged example, for instance `it 'upgrades [okproof:142.1]' do`.
- [ ] No other runner's row is changed, and the changelog has an "Unreleased" line.

**Files.** `README.md`, `CHANGELOG.md`.

**Hint.** Look at how the Jest and pytest rows are written. If the formatter needs a gem, say so in the "Then" column the way the Jest row mentions `jest-junit`. Other runners without a row (dotnet, Maven, Gradle, Mocha) are welcome as separate pull requests.

## 2. Add real-world JUnit and CTRF fixtures with a test that ingests them

**Why.** CONTRIBUTING.md asks for real-world fixtures in `test/fixtures`, but that folder does not
exist yet. Today's parser tests use hand-written XML, so quirks of real reporters (attributes,
nested suites, skipped tests, `system-out` blocks) are not pinned down.

**Acceptance criteria**

- [ ] `test/fixtures/` holds at least three small real reports, each from a different runner (for example pytest, Jest with `jest-junit`, Playwright), trimmed to a few tests and with no secrets, paths or personal data.
- [ ] Each fixture contains at least one passed, one failed and one skipped test, and at least one name carrying an `[okproof:<id>]` tag.
- [ ] A new test in `test/` ingests every fixture and asserts the verdict per criterion (met, failed, untested), not just that parsing did not throw.
- [ ] A short `test/fixtures/README.md` says which runner and version produced each file and how to regenerate it.
- [ ] `npm test` passes.

**Files.** `test/fixtures/*`, a new `test/fixtures.test.ts`, and a link from `CONTRIBUTING.md` if useful.

**Hint.** `test/junit-tokenizer.test.ts` and `test/ctrf.test.ts` show how existing tests call the parsers. Keep each fixture under a few KB.

## 3. Clearer error when the results file does not exist

**Why.** `okproof ingest nope.xml` and `okproof gate --results nope.xml` fail with a raw
`ENOENT: no such file or directory, open '<path>'`. A first-time user whose test step did not write
the file gets no hint about what to do next.

**Acceptance criteria**

- [ ] For a missing results file, `okproof ingest <file>` and `okproof gate --results <file>` print a message that names the file, says the results file was not found, and points at the "Works with" table in the README. No stack trace.
- [ ] The exit code is non-zero, as today.
- [ ] A test in `test/cli.test.ts` (or a new test file) runs the CLI with a missing path and asserts on the message.
- [ ] Other file errors (for example permission errors) keep their original message.

**Files.** `src/results-file.ts`, possibly `src/cli.ts`, `test/cli.test.ts`.

**Hint.** `src/results-file.ts` already produces a friendly message for oversized files; follow its style. Check for the `ENOENT` code on the error rather than matching the message text.

## 4. Say so when no test carries an okproof tag

**Why.** If the results parse but no test name contains `[okproof:<id>]`, `okproof ingest` prints
`0/1 criteria met, not proven` and nothing else. The usual cause (a reporter that drops the tag, or
tests nobody tagged) is invisible, so people think okproof is broken.

**Acceptance criteria**

- [ ] When a results file contains tests but none carries an okproof tag, `ingest` prints one extra line saying how many tests were read, that none had a tag, and the tag format to use.
- [ ] When at least one test carries a tag, the output is unchanged.
- [ ] The gate result and exit code do not change; this is a hint only.
- [ ] A test covers both cases.

**Files.** `src/cli.ts` (the ingest output), `src/junit.ts` or `src/ledger.ts` where tags are matched, a test in `test/`.

**Hint.** Reproduce with a two-line proof file and a JUnit file whose only testcase is named `no tag`. Keep the message to one line.

## 5. Add a worked "How to read a ledger" page

**Why.** The README explains verdicts and evidence levels in separate sections, but there is no
single page that takes one real ledger and explains each line. (There is no `okproof explain`
command; this issue is the docs version of that idea, and a command could be proposed later in its
own issue.)

**Acceptance criteria**

- [ ] A new `docs/reading-a-ledger.md` embeds the demo ledger from `examples/demo/out/ledger-101.md` and explains every row: verdict, level (`E2/E2 ▰▰`, `E0/E2 ▱▱`), and evidence text.
- [ ] It explains why `101.4` is FAILED and why `101.5` is untested, and what to change to turn each green (without hand-waving: name the test or the file).
- [ ] It links to the README sections "Evidence levels" and "Weak and unrelated tests".
- [ ] The README links to the new page, and every link in it resolves.

**Files.** `docs/reading-a-ledger.md` (new), `README.md` (one link), `CHANGELOG.md`.

**Hint.** Run `npm run demo` to see the same ledger live. Do not describe features that are not in the changelog.

## 6. Add `mocha` as an `okproof init --runner` choice

**Why.** `okproof init --runner` knows playwright, junit, ctrf, vitest, jest and pytest. Mocha users
get the generic `junit` text, which does not show a copy-paste tag example or a workflow.

**Acceptance criteria**

- [ ] `okproof init --runner mocha` is accepted and prints a Mocha tag example (`it('does the thing [okproof:142.1]', ...)`).
- [ ] With `--workflow`, the generated workflow runs Mocha with a JUnit reporter (name the reporter package in a comment) and passes the results file to the okproof Action.
- [ ] The unknown-runner error message and the usage string in `src/cli.ts` list `mocha`.
- [ ] A test in `test/init.test.ts` covers the example and the workflow, and the README's `--runner` list includes `mocha`.
- [ ] `npm test` passes.

**Files.** `src/init.ts` (`RUNNERS`, `tagExample`, `workflowFor`), `src/cli.ts` (usage string), `test/init.test.ts`, `README.md`.

**Hint.** Copy the shape of the `jest` and `vitest` branches. `init` never overwrites existing files, so use a temporary directory in the test the way `test/init.test.ts` already does.
