# Changelog fragments

Add one file here per change, named `<topic>.<category>.md`, for example `matrix-problems.fixed.md`.
The category is one of `added`, `changed`, `deprecated`, `removed`, `fixed`, `security`.
The file is the entry: lines starting with `- `, or plain text that becomes one bullet.

Do not edit `CHANGELOG.md` in a pull request. At release time `node scripts/changelog.mjs --release` moves every
fragment into the Unreleased section and deletes the files. Two pull requests then never touch the same lines.
