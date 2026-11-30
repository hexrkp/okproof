# Demo script (about 90 seconds)

Goal: show one claim ("Done 5/5") meeting the criteria, with the failing and the untested criterion on screen.

## Before you record

- Node 22 or later, Chrome, Chromium or Edge installed (set `OKPROOF_CHROME` if okproof cannot find one).
- A clean clone, dependencies installed, and a terminal at about 100 columns with a large font:

```bash
git clone https://github.com/okproof/okproof
cd okproof
npm install
```

- Open `examples/demo/AGENT_CLAIM.md` and `examples/demo/.okproof/101.md` in an editor, side by side.
- Do one dry run first. The demo takes about 15 seconds and the port and timings change, the counts do not.
- Record at 1080p or less. Do not show your username or paths outside the repo.

## Script

| Time | On screen | Say |
| --- | --- | --- |
| 0:00 | `examples/demo/AGENT_CLAIM.md` | "A coding agent finishes issue 101, Team notes, and writes: all five acceptance criteria are implemented and tested. Done. CI is green. Nothing in that message is checked." |
| 0:12 | `examples/demo/.okproof/101.md` | "These are the five criteria from the issue, in a proof file in the repo. Tests claim a criterion by tag, for example okproof colon 101 dot 1." |
| 0:25 | Terminal: type `npm run demo` and press Enter | "Now I run okproof's demo. It starts the app, runs real browser tests, and calls no model API." |
| 0:30 | Output scrolls: steps 1 to 4 | "It runs the tagged tests, runs a verifier on the criterion that failed, and replays what the verifier found in a fresh browser with no model. Only a bug that reproduces without a model counts." |
| 0:50 | The summary block | "Agent says done, five of five. okproof says three met, one failed, one untested. Not proven." |
| 1:00 | Point at the FAILED line, then the untested line | "Criterion 101.4 fails: notes are lost after a reload, and the replay confirms it. Criterion 101.5, export, has no test at all, so 'tested' was not true. The gate exits 1 and the merge is blocked." |
| 1:15 | `examples/demo/out/after-reload.png` (optional) | "Here is the app after a reload: the note is gone." |
| 1:22 | Terminal: type `npx okproof init --agents --workflow --runner playwright` (do not press Enter; or run it in a scratch repo) | "To use it on your repo: one command sets up the proof file, the workflow and the agent instructions. It never overwrites a file." |
| 1:30 | Repo URL on screen | "Limits: in this demo the agent and verifier are scripted, so it shows the pipeline, not model quality. Link below." |

## Commands, in order

```bash
npm run demo
# optional, in a scratch repo, not in the okproof clone:
npx okproof init --agents --workflow --runner playwright
```

## Expected final block

```text
================================================================
  Agent says: Done (5/5)
  okproof: 3 met · 1 failed · 1 untested — NOT PROVEN
================================================================
  met       101.1  A user can add a note and see it in the list
  met       101.2  Notes over 140 characters show an error and are not saved
  met       101.3  A user can delete a note
  FAILED    101.4  Notes are still there after a page reload
  untested  101.5  A user can export notes as a text file
================================================================
Gate: exit 1 (merge blocked)
```

## After recording

`npm run demo` rewrites the files in `examples/demo/out/` (new timings and screenshots). Run `git checkout examples/demo/out` so a recording session does not leave a diff.
