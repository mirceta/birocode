# Tasks — visualizations-tab

## 1. Backend — store + page + API
- [x] 1.1 `Services/Visualizations/VisualizationStore.cs`: record, load/save (temp+rename, unreadable guard), All / Get / ByTitle / Add / Update / Remove, first-run demo seed
- [x] 1.2 `Services/Visualizations/VisualizationPage.cs`: embed runtime + style injection, CSP constant, embed counting
- [x] 1.5 Cytoscape.js vendored as an embedded resource and inlined into a page that mentions it; `vizEmbed` page-side helper (watch / onState / openAgent / openCard) (D9)
- [x] 1.3 `Controllers/VisualizationsController.cs`: routes per design D6, page served no-store with CSP
- [x] 1.4 `Services/Visualizations/VisualizationsModuleExtensions.cs` + registration in `EmbeddedApi`

## 2. Arch tools
- [x] 2.1 `ArchAgentService.Visualizations.cs`: list / read / write / delete tools, audited
- [x] 2.2 `ArchMcpServer`: dispatch + catalogue entries
- [x] 2.3 Role prompt: "## Visualizations" section with embed syntax + example; `RoleVersionMarker` v26

## 3. Client — Management App
- [x] 3.1 `manage/vizBridge.js` (+ test): message types, `resolveHandles`, `resolveCards`, `agentRowOf`
- [x] 3.2 `manage/VisualizationsTab.jsx` + `visualizations.css`: list rail (create / rename / delete / pick), sandboxed iframe, bridge (fleet poll, board poll, open-agent, open-card)
- [x] 3.3 `ManageApp.jsx`: tab, weight, label, pane; i18n en + tr
- [x] 3.4 `UiModeContext`: `visualizationsTab: 'advanced'`
- [x] 3.5 `KanbanBoard.jsx`: passive `manage:open-card` highlight listener
- [x] 3.6 `npm run build:manage`, commit `events-app/manage/`

## 4. Tests + verification
- [x] 4.1 `tests/ClaudeWeb.Tests/VisualizationsTests.cs`: store CRUD + reload + seed-once, page composition + CSP, arch tools + catalogue + role prompt
- [x] 4.2 client `node --test` for `vizBridge`; add to `package.json` test list
- [x] 4.3 Headless-browser E2E on an isolated instance: create via the arch tool, see it in the tab, double-click opens the agent, dead handle, a Cytoscape graph page with live node state + dbltap open, persists across reload; screenshots for the PR
- [x] 4.4 Understanding app refreshed for this change
