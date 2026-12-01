# Changelog fragments

Add one file here per change, named `<topic>.<category>.md`, for example `matrix-problems.fixed.md`.
The category is one of `added`, `changed`, `deprecated`, `removed`, `fixed`, `security`.
The file is the entry: lines starting with `- `, or plain text that becomes one bullet.

Every pull request must add one. CI fails a pull request that adds none. When nothing user-visible changed (CI, tests, an
internal refactor) add a fragment with the category `none`: it satisfies the check and is not copied into the changelog.

Do not edit `CHANGELOG.md` in a pull request. At release time `node scripts/changelog.mjs --release` moves every
fragment into the Unreleased section and deletes the files. Two pull requests then never touch the same lines.
