# JSON output

`okproof check`, `gate`, `lint`, `explain`, `suggest` and `matrix` print one JSON document on stdout with `--json`. Notes, warnings and lint lines go to stderr. Every document has `"schemaVersion": 1` and `"command"`. Within a schema version fields are only added, never renamed or removed.

## check

`{ schemaVersion, command: "check", ok, dirs: [{ dir, proofs: [{ issue, title, criteria: [{ id, text, level? }] }] }], drift? }`

`drift` (with `--issue-body`): `{ issue, onlyInIssue: string[], onlyInProof: string[] }`. `ok` is false when they differ (exit 1).

## gate

`{ schemaVersion, command: "gate", ok, problems, notes, warnings, dirs: [{ dir, ok, problems, notes, ledgers? }] }`

`ledgers` (only with `--results`): `[{ issue, title, proven, criteria: [{ id, text, verdict, level?, required?, tests }] }]`. `verdict` is one of `met`, `failed`, `flaky`, `unproven`, `untested`, `insufficient`. The ledger files okproof writes (`ledger-<issue>.json`) carry `"schemaVersion": 1`; a ledger without the field (older okproof) is accepted, any other value is refused ("upgrade okproof"). Every ledger read from disk is validated first: an invalid one (wrong shape, unknown verdict, level outside 0 to 4, or `proven` disagreeing with its entries) is a gate problem naming the file, never a pass. With several proof folders, top-level `problems` are prefixed with `[dir]`. Exit code: 0 ok, 1 not proven, 2 usage or read error (no document).

## lint

`{ schemaVersion, command: "lint", ok, weak, asserting, overclaims, unrelated, dangling, suiteTagged, untested, filesScanned, notes }`

Findings carry `file`, `line`, `ids` (or `id`), `title`. `untested` is `[{ id, text }]`.

## explain

`{ schemaVersion, command: "explain", id, issue, text, source, verdict, level?, required?, why, tests: [{ title, status, assertions?, evidence?, quarantined? }], gaps }`

`source` is `results`, `committed-ledger` or `none`.

## suggest

`{ schemaVersion, command: "suggest", suggestions: [{ id, text, candidates: [{ title, file?, line?, score, shared, tag }] }], notes }`

## matrix

`{ schemaVersion, command: "matrix", ok, summary: { criteria, met, unmet, byVerdict }, issues: [{ dir, issue, title, criteria: [{ id, text, verdict, met, level?, required?, tests: [{ title, status, file? }], reason? }] }], problems, warnings, notes }`

`problems` lists proof files that could not be read. Their criteria are missing from the matrix, so any entry makes `ok` false.

`byVerdict` counts only unmet criteria (for example `{ "failed": 2, "untested": 1 }`). Within each issue the unmet criteria come first, in the order failed, flaky, unproven, untested, insufficient, partial, wrong-build, then the met ones. `file` is the source file the test runner reported, when it reported one. Exit code: 0 every criterion met (or `--report-only`), 1 at least one unmet, 2 usage or read error (no document).
