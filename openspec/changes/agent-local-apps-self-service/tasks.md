## 1. Build

- [x] 1.1 Registry: `LocalAppConfig.UpdatedBy/UpdatedAt`, `AddLocalApp(..., by, appId)`, `UpdateLocalApp`, attribution in `LocalAppInfo`, `GET /api/repos` and the controller's Operator stamp.
- [x] 1.2 `LocalAppDiscoveryCache.Upsert` (one port, the rest untouched).
- [x] 1.3 `LocalAppExport`: the file model, parse, repo-relative paths, path-under-repo rule.
- [x] 1.4 `RepoAgentToolbox.LocalAppsManage.cs`: register / update / remove / export / import with the guards, Event Console + audit; `AppRegistry` on the environment; attribution on the catalog row.
- [x] 1.5 Five tools on the `claude-web` server (dispatch, catalogue, instructions), the startup log, `my_local_apps` wording points at them.
- [x] 1.6 Client: `localAppMeta.js`, 🤖 badge + tooltip on the dock tile and the Local-tab chip, `/repos` reload on `done`, i18n (en, tr).
- [x] 1.7 `docs/agents.md` names the tools; Understanding app for this change.

## 2. Verify

- [x] 2.1 xunit `RepoAgentLocalAppsManageTests`: register (records, stamp, console, startable), id kept, refusals (name / port / harness port / folder outside / missing folder), conflicts, own-repo-only (repo B untouched, unknown identity), no registry, update (fields, port move, never-discovered app gains a command, refusals), remove (cache dropped / kept, still-listening note, harness refused), export (file, relative folders, exists, escape), import (fresh checkout, skips, idempotent, replace), import refusals, round trip on a second checkout, the pure pieces, the server's catalogue + dispatch.
- [x] 2.2 Tool-name pins updated (four test files); full C# suite green.
- [x] 2.3 node `localAppMeta.test.mjs`; `npm --prefix client test` green; client builds.

## 3. Ship

- [ ] 3.1 PR; merge + deploy on the Operator's word.
