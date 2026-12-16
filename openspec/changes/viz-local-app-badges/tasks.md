## 1. Build

- [x] 1.1 Page runtime (`VisualizationPage.cs`): `app` attribute on `<repo-agent>` → chip (`▣ name` / dashed red `✖ name`), tooltip, `viz:open-agent { handle, app }`, repaint on attribute change, `vizEmbed.openAgent(handle, app)` + `vizEmbed.app(handle, want)`; `CountAppEmbeds`.
- [x] 1.2 `embeds.apps` in the REST summary / item and in the arch's list / read / write results.
- [x] 1.3 Bridge (`vizBridge.js`): rows carry `apps` (null = not reported); `targetOfHandle(fleet, handle, app)`.
- [x] 1.4 Tab (`VisualizationsTab.jsx`): the open passes the app to `openAgentHarness`; list row "· n apps"; source hint.
- [x] 1.5 Arch: role guidance (v27) + `list_` / `write_visualization` tool text.
- [x] 1.6 `npm run build:manage`; commit `events-app/manage/`.

## 2. Verify

- [x] 2.1 .NET 1132/1132 (VisualizationsTests: app count, runtime, role); client 392/392 (vizBridge: app on the target, apps on the row).
- [x] 2.2 Lab (`.claudeweb-preview/vizapplab/lab.ps1`, one isolated harness from this branch, fresh store, no turn run): chip by id / by name / missing / none / dead agent; double-click → `…/studio?agent=…&app=admin`, `&app=robo-fleet` (resolved from the name), missing → agent without app + "app-missing"; scripted open; the corrected Recurring tasks page declares 5 agents · 5 apps.
- [x] 2.3 Understanding app refreshed.
- [ ] 2.4 Live after deploy: replace the "Recurring tasks" visualization's source with `.claudeweb-preview/vizapplab/recurring-fixed.html` (the tab's source editor, or the arch's `write_visualization`), then double-click each of its five buttons.

## 3. Ship

- [ ] 3.1 PR; merge + deploy on the Operator's word.
