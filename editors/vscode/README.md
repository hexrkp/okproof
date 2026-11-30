# okproof for VS Code

A small companion extension for [okproof](../../README.md). It is a separate package and is not part of the npm tarball.

- **Diagnostics** for `[okproof:<id>]` tags in test files: malformed tags, ids with no criterion in `.okproof/`, and (for `[okproof:142.3#a1b2]` tags) criterion text that changed since the test was tagged.
- **CodeLens** on criterion lines of `.okproof/*.md`: how many tests claim the criterion, from `.okproof/ledger-*.json`.
- **Go to definition** from a tag to its criterion line.

Build: `cd editors/vscode && npm install && npm run compile`, then "Developer: Install Extension from Location". The logic lives in `src/core.ts` and is tested from the repository root with `npm test`.
