# Editor integration

okproof does not ship an editor extension. An extension is a separate package with its
own release cycle, marketplace account and UI code, and okproof keeps zero runtime
dependencies, so it lives outside this one (deferred, E-13). What an editor needs from
okproof is already machine-readable, and this page says how to use it.

## What to read

| Need | Source | Notes |
| --- | --- | --- |
| Criteria and the tag for each | `okproof check` (text) or parse `.okproof/<issue>.md` | A criterion is a `- [ ]` line under `## #<issue> <title>`. A leading `{#id E3 pre}` block holds a stable id, a required level and the `pre` flag. The id is `<issue>.<id>`, or `<issue>.<position>`. |
| The verdict of each criterion | `.okproof/ledger-<issue>.json` | `entries[]` with `id`, `text`, `verdict` (`met`, `failed`, `unproven`, `untested`, `insufficient`; newer builds add `flaky`), `level`, `required`, `gaps[]` and `tests[]` (`title`, `status`, `evidence`). |
| Whether a ledger is current | `proof_sha256` in the ledger against a hash of the proof file | A mismatch is the gate's `STALE` state: show the verdict greyed out. |
| Which tests claim a criterion, and why it is in its state | `okproof explain <id> --json` | Proposed. It exists on the `feat/research-ingest` branch and is not in a release yet; until it ships, read `tests[]` from the ledger. |
| Where a proof file came from | the `<!-- okproof:issue ... -->` line under its heading | See `src/provenance.ts` and the README section on sync. |
| Weak or dangling tags | `okproof lint` (text) | No JSON output yet. |

A ledger written by `okproof ingest` or `gate --results` is the evidence the gate used.
A ledger committed to the repository is not trusted by the gate (anyone can write one),
so an editor should label it "last known result", not "proven".

## Ideas an extension can build on that data

- CodeLens above each `- [ ]` line of a proof file: the verdict, the level, and the number
  of claiming tests, with a command that opens them.
- Go to definition from a tag such as `[okproof:142.login]` in a test title to its
  criterion line, found by matching `<issue>.<id>` against the proof files.
- A diagnostic on a tag that names no criterion (dangling), and one on a criterion that no
  test title claims, using the same tag pattern as okproof: `\[okproof:([\w-]+\.[a-z0-9-]+)\]`.
- A hover on a criterion showing `gaps[]`: what is missing to reach the next evidence level.

## Rules an integration must keep

- Never compute a verdict. Read it from a ledger, or run `okproof gate`. A second
  implementation of the rules will drift.
- Treat criterion text and test titles as untrusted data: they come from issues and test
  files. Escape them in any web view, and never run them.
- Do not write to a ledger or edit criteria on the user's behalf. The MCP server
  (`okproof mcp`) is add-only by design for the same reason.
- Pin the okproof version the extension runs (`npx okproof@<exact version>`), and say which
  one it is.
