# Tasks — elaborate-ideas

## 1. Backend — store + API
- [x] 1.1 `Services/Ideas/ElaborateIdeaStore.cs`: record, load/save (temp+rename, unreadable guard), Add / Get / Update / Remove / ByIdea
- [x] 1.2 `Services/Ideas/ElaborateMarkdown.cs`: ProseMirror JSON → markdown, excerpt, whiteboard summary
- [x] 1.3 `Controllers/ElaborateController.cs`: routes per design D6; create-from-idea via `NotesService.FindByRef`
- [x] 1.4 `Services/Ideas/ElaborateModuleExtensions.cs` + registration in `EmbeddedApi`

## 2. Arch / Tasks tools
- [x] 2.1 `ToolListIdeas` and `TasksToolbox.ListIdeas` expose `elaboratedId` / `elaboratedTitle`
- [x] 2.2 `ArchAgentService.Elaborate.cs`: `ToolListElaborateIdeas`, `ToolReadElaborateIdea`
- [x] 2.3 `ArchMcpServer`: dispatch + catalogue entries; role prompt mentions the tools

## 3. Client — Management App
- [x] 3.1 `npm i @tiptap/react @tiptap/starter-kit @tiptap/extension-image @tiptap/extension-placeholder @tiptap/pm` (v3's starter kit already bundles link + underline)
- [x] 3.2 `manage/elaborateModel.js` (+ test): excerpt / title seeding / save-state helpers
- [x] 3.3 `manage/whiteboardModel.js` (+ test): shape records, normalise, hit-test, history, PNG export
- [x] 3.4 `manage/RichEditor.jsx`: TipTap editor + toolbar
- [x] 3.5 `manage/Whiteboard.jsx`: SVG editor + tool palette
- [x] 3.6 `manage/ElaborateModal.jsx`: popup, Document | Whiteboard, autosave + saved state
- [x] 3.7 `manage/ElaborateTab.jsx` + `elaborate.css`: list, create from scratch, rename, delete, open
- [x] 3.8 `ManageApp.jsx`: tab, weight, label, pane, OPEN_TAB_EVENT detail; i18n en + tr
- [x] 3.9 `IdeasPanel.jsx`: "Elaborate" action + "elaborated → open" marker
- [x] 3.10 `UiModeContext`: `ideasElaborate: 'advanced'`
- [x] 3.11 `npm run build:manage`, commit `events-app/manage/`

## 4. Tests + verification
- [x] 4.1 `tests/ClaudeWeb.Tests/ElaborateIdeasTests.cs`: store CRUD + reload, create-from-idea join, markdown render, tool catalogue + handlers
- [x] 4.2 client `node --test` for the two models; add to `package.json` test list
- [x] 4.3 Headless-browser E2E on an isolated preview build: promote, write, draw, reopen, reload; screenshots for the PR
- [x] 4.4 Understanding app refreshed for this change
