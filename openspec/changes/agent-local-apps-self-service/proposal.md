# A repo agent manages its own local apps: register, update, remove, export, import

## Why

Fleet task 7094be3e (the Operator, 2026-12-16 and again 2026-12-18, urgent): on 2026-12-17 the
spacex/biro-accounts agent built an app and could **not** register it with the harness —
registering a local app needed the Operator's password (`POST /api/repos/{id}/localapps` is
behind the login), so the Operator had to do it by hand on the machine's Local tab. The agent
already *sees* and *runs* its apps (`my_local_apps`, openspec repo-agent-local-apps); it must
also be able to *set* them: register, update, remove, and carry the list as a file so a fresh
checkout or another machine gets the same apps in one call.

## What the code says the records are (verified)

- A **registration** is a row in the repository registry (`repositories.json`,
  `RepositoryConfig.LocalApps`): id, name, port, kind. The Local tab, the dock's app tiles and
  the `/api/localview/<repo>/app/<id>/` proxy read it. It carries no folder and no command.
- An app's **folder, start command and build command** live only in the **discovery cache**
  (`local-app-cache/<repo>.json`, a `LocalAppFinding` per port). The Local Apps panel's Run /
  Stop / Restart and `my_local_apps` resolve them by port from there.
- Neither record says **who** wrote it or **when**.
- The repo-agent MCP server (`claude-web`, `POST /api/agents/mcp?repo=<id>`) takes the repo
  from the URL the harness itself wrote into the run's config — a tool call can only ever speak
  for the agent's own repo.

## What changes

Five tools beside `my_local_apps` on the repo agents' `claude-web` server, each writing the same
two records the Operator's form writes, so every existing reader shows the result:

| tool | does |
|---|---|
| `register_local_app(name, port, folder?, startCommand?, buildCommand?, id?)` | adds a kind-`repo` registration (id derived from the name unless given) and the cache finding with the folder (repo-relative, default the root) and commands |
| `update_local_app(app, name?, port?, folder?, startCommand?, buildCommand?)` | changes only the given fields; the id stays; the cache row moves with a port change |
| `remove_local_app(app, keepDiscovery?)` | drops the registration and (by default) the cache row |
| `export_local_apps(path?, overwrite?)` | writes the registered kind-repo apps with their folders and commands to `local-apps.json` at the repo root (format `claude-web/local-apps@1`), committable |
| `import_local_apps(path?, replace?, dryRun?)` | registers / updates from such a file, matching by id then port; skips and names the unsafe; `replace` prunes the rest; `dryRun` only reports |

**Attribution.** Every registration now carries `updatedBy` (`operator` from the Local tab's
form, `agent:<handle>` from a tool) and `updatedAt`. `GET /api/repos` exposes both; the dock's
app tiles and the Local tab's switcher show a 🤖 badge on an agent-set app and "set by agent
<handle> · 5 min ago" in the tooltip. Each change also lands in the repo's Event Console
("Register · <name> (agent)") and the autopilot audit, and the dashboard re-reads the repo list
when the agent's turn ends — no manual step.

**Guards.** Only the agent's own repo (structural — there is no repo argument); kind `repo`
only (loopback, proxied exactly like an Operator registration); the harness's own port refused;
one app per port per repo; a folder or file path must sit under the agent's checkout; the
harness apps (Understanding, Goal, Lab, events feed) can be neither changed nor removed; a start
command is stored as text and run only the way the Local Apps panel runs one (detached, in the
app's folder, by the same `LocalAppRunner` with the same self-guard on stop). Nothing here gives
an agent a right it did not have: it could already write any file in its checkout and launch
any process; what it gains is the harness *knowing* about its app.

## Impact

- Backend: `LocalAppConfig.UpdatedBy/UpdatedAt`, `RepositoryRegistry.UpdateLocalApp` + an
  id-keeping `AddLocalApp`, `LocalAppDiscoveryCache.Upsert`, `LocalAppExport` (file model),
  `RepoAgentToolbox.LocalAppsManage.cs`, one environment field, five tools on the server.
- Client: `localAppMeta.js` (badge / tooltip rule), the dock tile and Local-tab chip, repo
  reload on turn end, two i18n keys.
- Docs: `docs/agents.md` names the tools. No new endpoint, no new storage file beyond the
  export the agent asks for.
