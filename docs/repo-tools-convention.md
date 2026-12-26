# Repo-specific tools — the convention

This is the **agent-agnostic statement** of how a repository gives its own repo agent tools that
no other agent has. Any repo agent on any machine can read it off disk (or ask its harness with
`harness_help topic repo-tools-convention`) and add a tool to its repository from then on.

> The harness references this file as the single source of truth. If the convention changes,
> change it **here**.

## What it is

Every repo agent gets the same **common** tools: the harness's `claude-web` MCP server
(`my_effort`, `harness_help`, `my_local_apps`, …). A repository can add tools **only its own agent
gets** by committing one file at its root:

```
repo-tools.json
```

The file travels with the repository: the same repo checked out and registered on another
machine of the fleet gets the same tools, with no setting on that harness. Scripts the file
names live under the checkout (`tools/` by convention). This repository's own example is
`openspec_changes` → `tools/repo-tools/openspec-changes.mjs`.

## The file

```json
{
  "format": "claude-web/repo-tools@1",
  "tools": [
    {
      "name": "openspec_changes",
      "kind": "command",
      "description": "List the in-flight OpenSpec changes with task progress. Call it before starting work.",
      "command": "node",
      "args": ["tools/repo-tools/openspec-changes.mjs", "{filter}"],
      "cwd": "",
      "timeoutSec": 30,
      "env": { "GH_TOKEN": "$GH_TOKEN" },
      "parameters": {
        "filter": { "type": "string", "description": "only ids containing this", "required": false }
      }
    },
    {
      "name": "search_docs",
      "kind": "http",
      "description": "Full-text search of the product docs served by the docs-api local app.",
      "app": "docs-api",
      "method": "GET",
      "path": "/search?q={q}",
      "parameters": { "q": { "type": "string", "description": "the query", "required": true } }
    },
    {
      "name": "db",
      "kind": "mcp",
      "description": "The repo's own database MCP server (read-only queries).",
      "server": { "command": "node", "args": ["tools/db-mcp.mjs"], "cwd": "" }
    }
  ]
}
```

| field | rule |
|---|---|
| `format` | exactly `claude-web/repo-tools@1`; anything else is refused, never guessed at |
| `name` | `^[a-z][a-z0-9_]{1,39}$`, unique in the file, **not** a common tool's name |
| `description` | required; say what it does and when to call it — the agent reads it |
| `parameters` | `{ name: { type: string \| number \| integer \| boolean, description, required } }`; every `{name}` placeholder must be declared |
| `kind: command` | `command` (the program; a bare name is found on PATH, a relative path under the checkout), `args` (one entry per argument, `{param}` substituted, **no shell**), `cwd` (repo-relative, must stay under the checkout; default the root), `timeoutSec` (1..600, default 60), `env` |
| `kind: http` | `app` (the id, name or port of **one of this repo's registered local apps** — `my_local_apps` lists them), `method` (GET default), `path` (`{param}` URL-encoded), `body` (a JSON template; values JSON-escaped) |
| `kind: mcp` | `server: { command, args, cwd }` (stdio) or `server: { url }`; it joins that repo's turns as the MCP server `repo:<name>` |

**No secrets in the file.** `env` maps a variable name the tool wants to `$NAME_ON_THE_HARNESS`;
the harness passes its own value through at run time. A literal value is passed as written, so
never write a key there — the file is committed.

## What the agent sees

- `command` and `http` tools appear in the agent's tool list next to the common ones, each with
  the description suffix `[repo tool · repo-tools.json]`. A call returns data: for a command the
  exit code, stdout, stderr and duration; for http the status and body.
- an `mcp` tool is a separate MCP server named `repo:<name>` in the agent's turn; its tools are
  whatever that server lists.
- the tool runs with the **checkout as working directory**, as the harness user — exactly the
  rights the agent's own shell already has. It gets `CLAUDE_WEB_REPO` (the checkout path) and
  `CLAUDE_WEB_TOOL` (its name) in the environment.

## When it takes effect

The harness reads `repo-tools.json` **on use** — each time an agent lists or calls tools, or the
Operator opens the Tools tab — and re-parses only when the file's modification time or size
changed. So a harness start, an edit, a checkout and a pull all take effect on the next turn:
no restart, nothing to click.

A broken or invalid file never breaks a turn: the agent keeps the common tools, the invalid tool
(or the whole file) is listed with its problem in the Tools tab, and the dock's Event Console
gets one `Repo tools · file problem` line.

## The Tools tab, and the Operator's approval

The agent dock's **Tools** lane shows two groups: **"This repo's own tools"** (badge REPO, the
file path, each tool's kind, what runs, its parameters and env names) and the common harness
tools. A tool the Operator has not seen at its current content is marked **NEW** or
**CHANGED**; "Mark as seen" acknowledges the lot.

The host setting **Require approval for new or changed repo tools** (same tab, default off)
makes the stricter rule: an unacknowledged tool is hidden from the agent and a call to it
answers `awaiting-approval` until the Operator approves it there. Default off because a repo
tool adds no right the agent does not have; the marks are the honest signal for a change that
arrived by pull.

## Fleet

Each agent row of the fleet status (and so the Status tab's agent details) shows the repo's own
tools read-only — count and names, or the file problem — for this machine from the file and for
a peer from its describe. Tools are never callable across machines.

## How to add a tool to a repository (the short version)

1. Write the script under the checkout (e.g. `tools/<name>.mjs`); make it print its result to
   stdout and exit non-zero on failure.
2. Add an entry to `repo-tools.json` at the repo root (create the file with the `format` line if
   it is new): name, description, `command` + `args` with `{param}` placeholders, `parameters`.
3. Commit both. The agent's next turn lists the tool; the Tools tab shows it as NEW until you
   mark it seen.
