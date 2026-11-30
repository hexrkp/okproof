# okproof (Rust launcher)

okproof checks a pull request against the acceptance criteria in its issue and fails the merge check until each
criterion is backed by a passing test. It is a Node.js tool: the real project, docs and issue tracker are at
<https://github.com/okproof/okproof>.

This crate only makes `cargo install okproof` give you the `okproof` command. It runs the npm package of the same
version with `npx`, so Node.js 20 or newer must be installed. It contains no logic of its own. Apache-2.0.
