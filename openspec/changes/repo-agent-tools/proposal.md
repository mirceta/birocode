# repo-agent-tools — tools only one repo agent has, declared in its repository

Fleet task 96a1b5fb76c24fe2beabeafab34a20a7 (assigned by the arch, 2026-12-26).

## Why

Every repo agent gets the same harness tools (the `claude-web` MCP server) plus, per repo, the
Operator-configured Birokrat server. There is no way to give ONE repo agent a tool of its own —
a script that only makes sense in that repository, an endpoint of one of its local apps, an MCP
server it ships. The Operator's words: "it should be some file or whatever in that repository",
so the tools travel with the checkout to every machine of the fleet.

## What Changes

- **A committable file in the repo declares the tools: `repo-tools.json` at the repo root**
  (format tag `claude-web/repo-tools@1`), the sibling of `local-apps.json` (openspec
  agent-local-apps-self-service). Three kinds of tool: a **command** the harness runs (a program
  with arguments, no shell, under the checkout), an **http** call to one of the agent's own
  registered local apps, and a declared **mcp** server (stdio command or URL) the agent's turns
  get as an extra server. Parameters are declared per tool and substituted as `{name}`.
- **Exposure to exactly that agent**: the harness's repo-agent MCP server lists and dispatches the
  repo's command / http tools for the repo named in the MCP URL only; a declared mcp server is
  added to that repo's `--mcp-config` only. Another repo's agent never sees them.
- **Discovery and reload**: the file is read when a turn lists or calls tools, cached by its
  modification time and size — so a start, an edit, a checkout or a pull all take effect on the
  agent's next turn with no restart and no watcher. A broken or invalid file keeps the common
  tools, and the problem is shown in the Tools tab and in the Event Console.
- **The Tools tab** of the agent dock shows two groups: **"This repo's own tools"** (badge REPO,
  the file path, each tool's kind, what runs, its parameters, and NEW / CHANGED marks against
  what the Operator last acknowledged) and the common harness tools group. One button marks the
  repo tools as seen.
- **Safety**: a tool runs with the agent's checkout as working directory (a `cwd` must stay under
  it), gets only the harness process's environment plus the variables the file NAMES
  (`env` maps a name to `$HARNESS_VARIABLE`; values never live in the file), is bounded by a
  timeout (default 60 s, max 600 s) and an output cap, and cannot shadow a common tool's name.
  An Operator setting **"Require approval for new or changed repo tools"** (default off, see the
  design for why) hides unacknowledged tools from the agent until approved.
- **Fleet**: each agent row of the fleet status (local and peer, through the describe) carries its
  repo tools read-only (`repoTools`: count, names, problem); the Status tab's agent details show them.
- An example tool in this repo (`openspec_changes`, `tools/repo-tools/openspec-changes.mjs`) and
  the convention doc `docs/repo-tools-convention.md` (served by `harness_help`).

## Impact

- Backend: `Services/Agents/RepoTools/` (file model, store, approvals, runner, catalogue),
  `RepoAgentMcpServer` (per-repo list + dispatch), `ToolsConfigStore` (declared mcp servers),
  `ToolsController` (view + ack + setting), `ArchAgentService` / `FleetClient` (fleet rows).
- Client: `ToolsPanel.jsx` (two groups), `FleetStatus.jsx` (details row), i18n en + tr.
- Repo: `repo-tools.json`, `tools/repo-tools/openspec-changes.mjs`, `docs/repo-tools-convention.md`.
