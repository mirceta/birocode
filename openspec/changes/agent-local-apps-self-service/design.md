# Design — agent-local-apps-self-service

## D1 · Write where the Local tab writes

The tools write the two existing records — the registry row and the discovery-cache finding —
through the registry's own methods and a new cache `Upsert`. No third store, no shadow list: the
Local tab, the dock tiles, the proxy and `my_local_apps` all read what they read before and
therefore agree with the agent's view by construction.

## D2 · Scope is structural, not checked

The repo id reaches the toolbox from the MCP URL the harness wrote into the agent's config; the
tools take no repo argument, `LocalAppCatalog.Resolve` runs over the agent's own list only, and
every folder / file path is resolved under the agent's checkout (`LocalAppCatalog.FolderOf`,
`LocalAppExport.PathUnder`) and refused when it leaves it. A test registers, updates and removes
on repo A while repo B holds an app on the same port, and asserts B is byte-for-byte unchanged.

## D3 · Attribution lives on the row

`LocalAppConfig` gains `UpdatedBy` and `UpdatedAt`; `AddLocalApp` / `UpdateLocalApp` stamp them
(`operator` from the controller, `agent:<handle>` from the toolbox). Legacy rows read null and the
UI shows the old tooltip for them. The stamp travels through `LocalAppInfo` → `GET /api/repos` →
`LocalAppCatalog.App` → the tool's `data`, so the agent sees it too.

## D4 · Ids survive a round trip

`AddLocalApp` accepts a caller-chosen id (sanitized and de-duplicated exactly like a derived one),
so an exported `admin-console` is `admin-console` on the next machine and its Local-tab URL
`/api/localview/<repo>/app/admin-console/` is stable across checkouts. Import matches by id first,
then by port, so a renamed app keeps its id and a re-ported app keeps its id too.

## D5 · The file is the catalog row, repo-relative

`LocalAppExport.Build` takes the catalog rows (registered, kind repo) and writes id, name, port,
repo-relative folder (forward slashes, `""` = the root), start / build command, evidence. The
format tag `claude-web/local-apps@1` is checked on import; a bare array is accepted too. Parse
names every defect (no name, port out of range, two apps on one port) rather than guessing.

## D6 · Import is idempotent and explicit

Each entry ends `added` / `updated` / `unchanged` / `skipped (reason)`; `replace` adds `removed`
for registered kind-repo apps the file lacks. A second import of the same file changes nothing and
emits no Event Console line. `dryRun` runs the whole plan without writing. Harness apps are never
in the file and never touched by `replace`.

## D7 · Port change moves the cache row

`update_local_app` with a new port deletes the finding on the old port and upserts on the new one
with the kept folder / commands; the answer warns when the old port is still listening, because
`my_local_apps stop` resolves by the registered port and will no longer reach it.

## D8 · The Operator sees it with no step

The dashboard already reloads `/repos` on a `session` event; this change adds the reload on
`done`, so an app registered mid-turn is on the dock tile and the Local tab the moment the turn
ends. The Event Console line and the 🤖 badge say an agent did it.
