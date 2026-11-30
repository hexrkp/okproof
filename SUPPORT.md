# Support

## I have a question or I am stuck

1. Read the [README](README.md): the quick start, "Works with" (runner recipes), and the sections for the part you use. [docs/trust.md](docs/trust.md) explains what the gate believes; [WHY.md](WHY.md) explains the principles.
2. Run `npx okproof doctor` to check your setup (CODEOWNERS, branch protection, workflow). It is read-only.
3. Search the [existing issues](https://github.com/okproof/okproof/issues). Your question may already have an answer.
4. If you are still stuck, open a [new issue](https://github.com/okproof/okproof/issues/new/choose) and say which runner you use, the okproof version (`npm ls okproof`), and what you expected.

okproof is maintained by one person. Expect replies within a few days, not hours. There is no paid support.

## I found a bug

Open a **bug report** (issue template "Bug report"). Include the command you ran, what you expected, what
happened, your Node version and operating system, and a minimal proof file and results file if you can. A
failing test is the best bug report. Please redact anything private from logs and results.

## I want a feature

Open a **feature request** and fill in the acceptance criteria field: how will we know it is done? okproof
asks that of every pull request, so we ask it of its own issues.

## I found a security problem

**Do not open a public issue.** Report it privately through GitHub:
[Security, Report a vulnerability](https://github.com/okproof/okproof/security/advisories/new). See
[SECURITY.md](SECURITY.md) for scope and response times. "A way to make a ledger say proven when a criterion
did not pass" is in scope and is exactly what we want to hear about.

## I want to contribute

See [CONTRIBUTING.md](CONTRIBUTING.md). Starter tasks are in [docs/good-first-issues.md](docs/good-first-issues.md),
and independent reviewers are especially welcome: [docs/reviewers-wanted.md](docs/reviewers-wanted.md).
