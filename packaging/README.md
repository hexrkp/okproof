# Packaging

okproof is an npm package. The folders here make the same `okproof` command available from other package
managers, and keep the name from being taken by someone else. Each one is a thin launcher that runs the npm package
of the same version; none has logic of its own, so there is one thing to audit.

| Folder | Registry | What it is | How it is checked |
| --- | --- | --- | --- |
| `pypi/` | PyPI (`pip install okproof`) | A Python launcher that runs `npx okproof@<version>` | Built and checked with twine; the launcher's tests run with `python -m unittest` |
| `crates/` | crates.io (`cargo install okproof`) | A Rust launcher that does the same | Not built in CI here: run `cargo build` before publishing |
| `docker/` | Docker Hub or GHCR | Node on a pinned base image with the npm package installed | Not built in CI here: run `docker build` before publishing |

## Publishing (by the maintainer, after the npm release)

Publish only after `okproof@<version>` is on npm, because every launcher runs that exact version. Bump the version in
each folder to match `package.json`. Each registry needs its own account and token, created by the maintainer; none
of that is stored in this repository.

- **PyPI:** `cd packaging/pypi`, delete any old `dist`, `build` and `*.egg-info` folders, copy the repository's `LICENSE` next to `pyproject.toml`, then `python -m build && twine check dist/* && twine upload dist/*`. Uploading from a stale `dist` would publish old files, and a PyPI version can never be re-uploaded.
- **crates.io:** `cd packaging/crates && cargo build --release && cargo publish`
- **Docker:** `docker build -t okproof/okproof:<version> --build-arg OKPROOF_VERSION=<version> --build-arg OKPROOF_SHA512=<hex sha512 of okproof-<version>.tgz> packaging/docker` (the build checks the tarball against that hash; the Dockerfile header shows how to get it),
  then `docker push okproof/okproof:<version>` (or tag it `ghcr.io/okproof/okproof:<version>`).

Registries remove packages that only hold a name. Keep these launchers working, and keep their descriptions pointing
at this repository.
