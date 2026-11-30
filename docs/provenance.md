# Who made okproof, and how to check it

okproof is open source under Apache-2.0, so anyone may copy, change and redistribute the code. Nothing can
stop that, and this page does not pretend otherwise. What protects the project is three things you can check:
who wrote it first, that a release is the official one, and that the name and logo are reserved.

This is practical information, not legal advice.

## Who made it, and when

The record does not depend on our say-so:

- **The npm registry** dates every published version. `npm view okproof time --json` lists when the package was
  created and when each version was published. That timestamp is set by the registry, not by the author.
- **The git history** starts on 24 November 2026: `git log --reverse --format="%h %ad %an" --date=short | head`.
  Commit dates are set by whoever commits, so treat them as supporting evidence and the registry as the stronger one.
- **The build attestation of every release** is recorded in Sigstore's public transparency log, which dates it
  independently of the maintainer and of GitHub.
- **GitHub releases and tags** are dated by GitHub.
- **The copyright notice** is in [NOTICE](../NOTICE): Copyright 2026 Rudra Kumar Pandey. Apache-2.0 requires anyone
  who redistributes the code to keep the LICENSE and NOTICE files.
- **Contributions** come in under the [DCO](../CONTRIBUTING.md) sign-off and the [CLA](../CLA.md), so every line in
  the repository has a recorded right to be there.

## Check that a release is the official one

Every release is built by the release workflow from a commit on `main`, published to npm with a provenance
attestation, and its tarball is attested with a signature that names the repository, the commit and the workflow run.

- In a project that installed okproof: `npm audit signatures` checks the registry signature and the provenance
  attestation of everything installed, okproof included.
- For a tarball downloaded from the releases page:
  `gh attestation verify okproof-<version>.tgz --repo okproof/okproof` passes only if this repository's workflow built it.
- The GitHub Action installs the published package for its own version and runs the same check
  (see the README, "GitHub Action").

A copy that has the same code but no valid attestation for `okproof/okproof` is not an official release. That is
allowed under the licence, but it may not call itself okproof (below).

## The name and logo

The licence covers the code, not the brand. [TRADEMARK.md](../TRADEMARK.md) reserves the name "okproof" and the logo:
a fork is welcome, and must use a different name and logo and say it is a fork. A package, repository, service or
company that uses the name without permission, or implies it is the official project, breaks that policy.

## If someone claims the project is theirs, or passes off a copy

1. **Keep the evidence.** Save the page or message, and the dates from the registry and the history above.
2. **Do not argue in public.** Link this page and the registry record if you must reply.
3. **Report it to the platform.** GitHub has a DMCA takedown process (for copies that strip the licence or notice)
   and a policy against impersonation; npm has a process for name disputes and look-alike (typosquat) packages.
   Say that the copy uses the okproof name or logo, or removes the Apache-2.0 notices.
4. **Tell the maintainer** through [SECURITY.md](../SECURITY.md) if the copy ships altered code under the okproof
   name, because that is a supply-chain risk for users.

## Further hardening

Copyright exists from the moment of writing in most countries, so none of this is required.

- **Timestamp a release tarball.** [`scripts/timestamp-release.ps1`](../scripts/timestamp-release.ps1) checks that a
  release tarball is the official build, anchors its hash with OpenTimestamps, and attaches the proof to the release.
  The maintainer runs it by hand; CI does not.
- **Register the trademark** for the name in the countries that matter. Use of a name creates some rights on its
  own, and registration makes them easier to enforce. Search existing marks first.
- **Register the copyright** where a registration is needed before suing (the United States, for example).
- **Reserve the name** on the other package registries and on a domain before someone else does.
