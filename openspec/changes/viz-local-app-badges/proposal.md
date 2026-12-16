# A visualization's agent button can open the agent on one of its local apps

## Why

The Operator, 2026-12-16. On the Recurring tab, "Open harness" on a tracking card opens the repo agent
**and** the local app the job runs in (openspec `recurring-open-local-app`). A visualization's
`<repo-agent handle>` button only opens the agent. The "Recurring tasks" visualization shows the same
five tracking cards, prints "Runs in app …" as text, and its buttons then land on the agent without
the app — the Operator has to find and click it by hand.

## What changes

- **One more attribute on the button.** `<repo-agent handle="MACHINE/repo#n" app="id or name">`. The
  button shows the app as a chip (`▣ Admin console`) and a double-click opens the agent **on that
  app** through the same shared opener the Recurring tab uses (`openAgentHarness({…, app})` →
  `…/studio?agent=<repoId>&app=<appId>`, or the open-agent message when the tab is already open).
- **The app is checked against the fleet.** The fleet row the page receives lists the agent's apps.
  Named by id or by name (case-insensitive) → the chip shows the app's name. Listed apps, this one
  absent → dashed red `✖ name`; the agent still opens, without the app, and the dashboard's existing
  "app not found" notice says so. A machine that does not report apps → the chip shows the app as
  written and the agent's dock checks it.
- **Scripted pages.** `vizEmbed.openAgent(handle, app)`; `vizEmbed.app(handle, want)` resolves an app;
  each agent row carries `apps`.
- **Counts.** `embeds.apps` — how many agent buttons name an app — in the tab's list row
  ("5 agents · 5 apps") and in the arch's `list_visualizations` / `read_visualization` /
  `write_visualization` results.
- **The arch.** Role guidance (v27) and the `write_visualization` tool text teach the attribute and
  say to use a tracking card's `appId`.
- **The "Recurring tasks" page.** Each of its five buttons names the app its card tracks. The page is
  Operator data in the live store (not in git): the corrected source ships as
  `.claudeweb-preview/vizapplab/recurring-fixed.html` and is applied after this change is deployed.

Not changed: a button without `app` behaves exactly as before; the bridge still has three message
types; the page's sandbox and CSP are untouched (the app name travels in the existing
`viz:open-agent` message; the tab resolves the target, the page never sees a URL).

## Impact

- Specs: `management-app` (ADDED), `arch-agent` (ADDED).
- Code: `VisualizationPage.cs` (runtime + style + `CountAppEmbeds`), `VisualizationsController.cs`,
  `ArchAgentService.Visualizations.cs`, `ArchAgentService.cs` (role v27), `ArchMcpServer.cs`,
  `client/src/manage/vizBridge.js`, `VisualizationsTab.jsx`, rebuilt `events-app/manage`.
