# Design — repo-agent-tools

## D1. Where: `repo-tools.json` at the repo root

The same place and shape family as `local-apps.json`: a visible, committable JSON file with a
`format` tag that is refused when unknown. One file per repo; scripts it names live anywhere
under the checkout (`tools/` by convention). No per-harness setting is needed on any machine.

```json
{
  "format": "claude-web/repo-tools@1",
  "tools": [
    { "name": "openspec_changes", "kind": "command", "description": "…",
      "command": "node", "args": ["tools/repo-tools/openspec-changes.mjs", "{filter}"],
      "cwd": "", "timeoutSec": 60, "env": { "GH_TOKEN": "$GH_TOKEN" },
      "parameters": { "filter": { "type": "string", "description": "…", "required": false } } },
    { "name": "search_docs", "kind": "http", "description": "…",
      "app": "docs-api", "method": "GET", "path": "/search?q={q}",
      "parameters": { "q": { "type": "string", "required": true } } },
    { "name": "db", "kind": "mcp", "description": "…",
      "server": { "command": "node", "args": ["tools/db-mcp.mjs"] } }
  ]
}
```

## D2. Three kinds, three executors

| kind | what the harness does | where it shows |
|---|---|---|
| `command` | `Process.Start(command, args…)` with `ArgumentList` (no shell), working dir = the checkout or a `cwd` under it, `{param}` substituted inside each arg, `env` names mapped from the harness process, timeout, stdout/stderr captured (64 KB cap), exit code returned | the `claude-web` MCP server's `tools/list` for that repo |
| `http` | one request to `http://127.0.0.1:<port of the agent's own registered local app><path>`; `{param}` substituted URL-encoded in `path`, raw in a JSON `body` template; GET or POST; status + body text (64 KB cap) | same |
| `mcp` | an extra `mcpServers` entry named `repo:<name>` in that repo's `--mcp-config` (stdio: command + args + cwd under the checkout; or `url`) — the CLI connects, its tools are the server's own | the Tools tab lists the declaration; the agent's turn enumerates its tools |

A tool is an MCP tool with the declared parameters as its input schema; its description is
suffixed with `[repo tool · repo-tools.json]` so the agent, too, can tell it apart.

## D3. Discovery: stat on use, no watcher

`RepoToolsStore.Load(repoId)` reads the file when its (mtime, length) differs from the cached
pair — a stat per `tools/list` / `tools/call` / Tools-tab GET, which is cheap. That single rule
covers start, edit, checkout and pull. When the parsed result differs from the previous one the
store emits an Event Console line (`repo-tools · changed | error`). A missing file is "no repo
tools", not an error.

## D4. Broken file

Parse or validation errors become `problem` on the view; the tool list is the common tools only;
the Tools tab shows the problem next to the file path; nothing throws into a turn. Validation:
`name` matches `^[a-z][a-z0-9_]{1,39}$`, is unique in the file and is not a common tool's name;
`kind` is one of the three; a command tool has a `command`; an http tool has `app` and `path`;
an mcp tool has `server.command` or `server.url`; `cwd` stays under the checkout; `timeoutSec`
is 1..600; parameter types are string | number | integer | boolean.

## D5. Identity and rights

The repo id comes from the MCP URL the harness wrote (never from the model); the catalogue
resolves the repo's path from the registry. A command runs as the harness user with the
checkout as its directory — exactly what the agent's own shell can already do; the file adds
no rights. Environment: the harness process environment, plus the `env` map where a value
`$NAME` means "pass the harness's NAME through" (a literal value is passed as written, so
secrets must not be written there; the doc says so and the Tools tab shows the map).

## D6. New / changed, and the approval setting

Each tool has a fingerprint (SHA-256 of its canonical JSON). `RepoToolAcks` (data dir,
`repo-tools-acks.json`) keeps, per repo, the fingerprints the Operator acknowledged, plus one
host setting `requireApproval`. A tool whose fingerprint is unknown is NEW (no earlier
fingerprint under that name) or CHANGED. The Tools tab marks both and offers "Mark as seen".

Recommendation, built: **`requireApproval` default off.** Reason: a repo tool runs with the
agent's own rights in the agent's own checkout — the agent could run the same command through
its shell today, so a gate protects nothing against the agent; what it guards against is a
change pulled from elsewhere, and for that the NEW / CHANGED marks are the honest signal. The
Operator who wants the stricter rule flips the toggle: then an unacknowledged tool is hidden
from `tools/list`, a call to it answers `awaiting-approval`, and "Approve" = acknowledge.

## D7. Fleet

The local fleet rows and the describe carry `repoTools { count, names, problem }`; a peer's
rows take it from its describe (null on a build that predates it → unknown, not empty). The
Status tab's agent details show "repo tools: n · names" or the problem. Nothing is callable
across machines; the arch's `list_agents` is unchanged (not done, see the PR body).
