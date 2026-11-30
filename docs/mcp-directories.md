# Listing text for MCP server directories

Ready to paste into the free submission forms of MCP server directories. The official
registry is covered separately in [mcp-registry.md](mcp-registry.md).

**Name:** okproof

**One line (under 100 characters):** Proves agent-written pull requests against their acceptance criteria with passing tests.

**Short description:**
okproof is an MCP server that gives a coding agent the acceptance criteria of its task and
checks, with tests, that each one is proven before the agent says "done". It reads criteria from
`.okproof/<issue>.md`, matches them to tests tagged `[okproof:<issue>.<n>]`, ingests JUnit or CTRF
results from any runner (Playwright Test included) and reports which criteria are proven, failing
or untested. Zero runtime dependencies.

**Install / run (stdio):**
```
npx okproof mcp
```

Client configuration:
```json
{ "mcpServers": { "okproof": { "command": "npx", "args": ["okproof", "mcp"] } } }
```

**Links:**
- npm: https://www.npmjs.com/package/okproof
- Source: https://github.com/okproof/okproof
- Licence: Apache-2.0

**Categories / tags:** testing, quality assurance, pull requests, acceptance criteria, developer tools, code review

**Transport:** stdio. **Auth:** none.
