# Tasks — repo-agent-tools

## 1. Backend
- [x] 1.1 `Services/Agents/RepoTools/RepoToolsFile.cs`: model, parse, validate (D1, D4), fingerprint
- [x] 1.2 `RepoToolsStore.cs`: per-repo cache by (mtime, length), change events (D3)
- [x] 1.3 `RepoToolAcks.cs`: acknowledged fingerprints + `requireApproval` (D6)
- [x] 1.4 `RepoToolRunner.cs`: command + http executors (D2, D5)
- [x] 1.5 `RepoToolsCatalog.cs`: the per-repo view (states), MCP tool list, dispatch, declared mcp servers
- [x] 1.6 `RepoAgentMcpServer`: `ToolsListFor(repoId)` + dispatch fallback; `ToolsConfigStore.RepoServers`; DI
- [x] 1.7 `ToolsController`: `repoTools` in the view, `POST /api/tools/repo/ack`, `PUT /api/tools/repo/approval`
- [x] 1.8 Fleet: `repoTools` on local rows + describe, `FleetClient.PeerRepoTools`, peer rows (D7)

## 2. Client
- [x] 2.1 `dashboard/repoTools.js` (+ node test): state words, badges, grouping
- [x] 2.2 `ToolsPanel.jsx`: "This repo's own tools" group first, problem, marks, Mark as seen / Approve, the setting toggle
- [x] 2.3 `FleetStatus.jsx`: agent details row; i18n en + tr

## 3. Repo + docs
- [x] 3.1 `repo-tools.json` + `tools/repo-tools/openspec-changes.mjs` (the example, end to end)
- [x] 3.2 `docs/repo-tools-convention.md` (how to add a tool to a repository; `harness_help` topic)

## 4. Verification
- [x] 4.1 `tests/ClaudeWeb.Tests/RepoToolsTests.cs`: parse / validate / fingerprint, reload on change, scope (two repos), command run with substitution + cwd + timeout, http against a local listener, approval gating, declared mcp server in the config, broken file keeps common tools
- [x] 4.2 `dotnet test`, `npm --prefix client test`, client build; the example tool proven on an isolated instance (`client/tests/ui/e2e-repo-tools.mjs`: API, dock Tools lane, Status tab, screenshots); the MCP call path itself is exercised in xunit through `RepoAgentMcpServer.Handle` (the per-process bearer is not exposed to a browser)
