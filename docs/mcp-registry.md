# Listing okproof in the MCP Registry

okproof ships an MCP server (`okproof mcp`, stdio). The official MCP Registry lists
it by reading `server.json` at the repository root and checking that the npm package
`okproof` declares the same `mcpName` in its `package.json`.

## What is in the repository

- `package.json` has `"mcpName": "io.github.okproof/okproof"`. This ships inside the npm
  tarball and is how the registry proves you own the npm package.
- `server.json` is the registry manifest. It is **not** shipped in the npm tarball (the
  registry reads it from the repo, not from npm), and `npm run smoke` checks that it is
  not packed.
- `node scripts/check-server-json.mjs` checks that `server.json` matches `package.json`
  (name equals `mcpName`, versions equal, required fields present, description at most 100
  characters). `npm test` and `npm run smoke` run it.

The fields follow the registry's draft `server.schema.json` for an npm stdio package
(`registryType: npm`, `transport.type: stdio`, `runtimeHint: npx`, and the positional
package argument `mcp`). The `$schema` value is the dated URL used in the registry's own
examples; update it if the registry publishes a newer one.

## Each release

1. Bump `version` in `package.json` **and** both `version` fields in `server.json`
   (top level and `packages[0]`). The check script fails if they differ.
2. Publish to npm first. The registry rejects a version whose npm package does not
   exist yet.
3. Publish to the registry.

## Manual publish

```
# install mcp-publisher from https://github.com/modelcontextprotocol/registry/releases
mcp-publisher login github      # device flow; sign in as the okproof account
mcp-publisher publish           # run in the repository root
```

The `io.github.okproof/*` namespace is only available to the `okproof` GitHub account, which owns the
repository, so login as that account.

## Automatic publish (off by default)

`release.yml` has an optional last job, `mcp-registry`. It runs after the npm publish
succeeds, downloads a pinned `mcp-publisher` release, verifies its Sigstore bundle, logs in
with GitHub OIDC (`mcp-publisher login github-oidc`) and publishes `server.json`.

To turn it on, the maintainer sets the repository variable `MCP_REGISTRY` to `true`
(Settings, Secrets and variables, Actions, Variables). Nothing else is needed: it uses no
secret. If OIDC login is refused for the `io.github.okproof` namespace, leave the variable
unset and use the manual steps above. To upgrade the publisher, change `MCP_PUBLISHER_VERSION`
in `release.yml` deliberately; do not point it at a moving URL.
