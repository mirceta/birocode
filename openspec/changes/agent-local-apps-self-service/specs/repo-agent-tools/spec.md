## ADDED Requirements

### Requirement: A repo agent registers, updates and removes its own local apps
The `claude-web` server SHALL offer `register_local_app(name, port, folder?, startCommand?,
buildCommand?, id?)`, `update_local_app(app, name?, port?, folder?, startCommand?, buildCommand?)`
and `remove_local_app(app, keepDiscovery?)`. They SHALL write the same two records the Local tab's
form writes — the repository registry's app row (id, name, port, kind `repo`) and the discovery
cache's finding for that port (repo-relative folder, start and build commands) — so the Local tab,
the dock's app tiles, the `/api/localview/<repo>/app/<id>/` proxy and `my_local_apps` show the
result with no further step and no Operator password. Every write SHALL stamp the row with
`agent:<handle>` and the time, land in the repo's Event Console titled "Register · <name> (agent)"
/ "Update · …" / "Remove · …", and in the autopilot audit. The tools SHALL act only on the repo
the call speaks for (the MCP URL's repo; no repo argument exists) and SHALL refuse: a port
outside 1..65535 or equal to the harness's own port; a port or id already registered for this
repo (`conflict`, naming `update_local_app`); a folder outside the agent's checkout or one that
does not exist; a harness app (Understanding, Goal, Lab, events feed: `always-on`); an update of a
discovered-but-unregistered app (`unregistered`, naming `register_local_app`). `update_local_app`
SHALL change only the fields given, keep the id, and move the cache row when the port changes.
`remove_local_app` SHALL drop the cache row too unless `keepDiscovery`, and SHALL say when the
app is still listening (removing a registration stops nothing).

#### Scenario: An agent registers the app it just built
- **WHEN** the prg agent calls `register_local_app` with name "Admin console", port 5300, folder `apps/admin`, startCommand `npm run dev`
- **THEN** the registry holds `admin-console` (:5300, kind repo, updatedBy `agent:prg`, updatedAt now), the cache holds a finding for :5300 with folder `apps/admin` and `npm run dev`, the Event Console shows "Register · Admin console (agent)", the answer is `registered` with the Local-tab URL, and `my_local_apps action start app=admin-console` launches it

#### Scenario: Only the agent's own repo
- **WHEN** repo "other" has an app on :5300 and the prg agent registers, updates and removes an app on :5300
- **THEN** "other"'s list is unchanged and `remove_local_app app="Other console"` from prg answers `not-found`

#### Scenario: Not the harness, not twice
- **WHEN** an agent registers on the harness's port, or on a port already registered for its repo
- **THEN** the first answers `error` naming the harness, the second `conflict` naming the existing id and `update_local_app`, and nothing is written

#### Scenario: A registered-but-never-discovered app gains a start command
- **WHEN** the Operator registered :5400 on the Local tab and the agent calls `update_local_app app=5400 folder=apps/api startCommand="dotnet run"`
- **THEN** the cache holds the finding, the row is restamped `agent:<handle>`, and `my_local_apps action start app=5400` launches it

### Requirement: A repo agent exports and imports its local apps as a committable file
The `claude-web` server SHALL offer `export_local_apps(path?, overwrite?)` and
`import_local_apps(path?, replace?, dryRun?)`. Export SHALL write the repo's registered kind-repo
apps — id, name, port, repo-relative folder, start and build commands, evidence — as JSON with the
format tag `claude-web/local-apps@1` to `local-apps.json` at the repo root unless `path` (relative,
under the repo) says otherwise, refusing to replace an existing file without `overwrite`, and
SHALL name the apps that have no start command. Import SHALL read such a file (or a bare array),
refuse an unknown format tag, a missing file or a path outside the repo, and for each entry match a
registered app by id then by port and `add` / `update` / leave `unchanged` it, `skip` and name an
entry on the harness's port or with a folder outside the repo; with `replace` it SHALL also remove
registered kind-repo apps the file lacks; with `dryRun` it SHALL report the plan and write nothing.
A second import of the same file SHALL change nothing and emit no Event Console line. Ids SHALL
survive the round trip so the Local-tab URL is the same on every checkout.

#### Scenario: Round trip onto a fresh checkout
- **WHEN** prg exports with "Admin console" (`admin-console`, :5300, `apps/admin`, `npm run dev`) and the file is committed and imported on a second checkout registered as another repo
- **THEN** that repo holds `admin-console` :5300 with the folder and command, stamped by its own agent, and `my_local_apps` lists it with the folder resolved under the new checkout

#### Scenario: Import is explicit about what it skipped
- **WHEN** the file lists an app on the harness's port and one in `../other`
- **THEN** both are `skipped` with the reason in the per-app results and the rest are imported

### Requirement: The tool catalogue names the five tools
`tools/list` SHALL list `register_local_app`, `update_local_app`, `remove_local_app`,
`export_local_apps` and `import_local_apps` after `my_local_apps`; the server's `initialize`
instructions SHALL say the agent manages its own list with them, no Operator and no password,
and only its own repo's; `docs/agents.md` SHALL name them.

#### Scenario: The agent knows the tools exist
- **WHEN** a repo agent's turn starts
- **THEN** its tool list carries the five tools with their schemas (`register_local_app` requires `name` and `port`) and the instructions mention `register_local_app`
