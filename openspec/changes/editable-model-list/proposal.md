# The agent chats' model list is editable from the dashboard — Fable 5.2 today, the next one without a redeploy

## Why

Fleet task bf916630 (the Operator, 2026-11-29): Fable 5.2 is out and must be in the model
dropdown of the arch chat and the repo-agent chats. And the pattern — a harness task plus a
fleet redeploy every time a model ships — is tedious; the dropdown should be editable in
place so a new model is an edit, not a release.

## What the code says (verified)

- The dropdown (`ModelSelector`, mounted by the repo-agent composer AND the arch chat — one
  component) read a hard-coded `MODEL_GROUPS` array; PR #169 added a free-text "Custom model
  id…" entry remembered per browser.
- The backend never checks an id against any list: `AgentProviders.ProviderOfModel` only
  decides the engine family and `ClaudeCliAdapter` passes the id verbatim as `--model`. An
  unknown id fails in the CLI and the turn's error shows in the chat. The ClaudeMonitor
  gateway plays no part in chat model selection.
- Dashboard settings live per harness as JSON stores under the data dir behind
  `api/settings/*` (`uisettings.json`, `status-pins.json`, `view-presets.json`); nothing syncs
  settings hub → peers.
- The Management App's Arch pane runs outside `Layout`'s contexts, so a React context would
  not reach it — a module-level store with `useSyncExternalStore` (the `taskFilterStore`
  pattern) does.
- Verified against the installed CLI (2.1.332): `claude-fable-5-2`, `claude-opus-5-5`,
  `claude-sonnet-5-5`, `claude-haiku-5-5` all answer "ok"; a made-up id fails with
  `unrecognized_model` — an error, not a crash.

## What changes

- **A persisted catalogue** on each harness: `ModelCatalogService` (`models.json`, temp+rename),
  `GET`/`PUT /api/settings/models` → `{ models: [{ id, label, provider, notes }], defaultId }`.
  Seeded with what the client shipped plus the Claude 5 family — `claude-fable-5-2` (newest,
  first), `claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5`, keeping
  `claude-fable-5-1` and the rest; **the default stays `claude-fable-5-1`**. Validation is
  shape only (one word, printable ASCII, unique, ≤ 60); the provider is derived from the id
  when not given; the default is kept inside the list.
- **The dropdown reads it** through `modelCatalogStore` (seed until loaded) in every chat; the
  existing free-text entry keeps working; a `(default)` mark on the default.
- **"Manage models…"**, the dropdown's last entry, opens a dialog: a table of label · id ·
  provider · notes with add, edit in place, remove, ▲ / ▼ reorder and a radio for the default;
  Save PUTs the whole list and every open dropdown on the page follows without a reload.
- **Passed through exactly as today**: a chosen id goes to `--model` unchanged; an unknown id
  shows the provider's error in the chat.
- **Fleet**: per harness — another machine repeats the edit or copies `models.json`
  (documented in the dialog and the PR); there is no settings sync to use.

## Impact

Backend: `Services/Settings/ModelCatalogService.cs`, `Controllers/ModelCatalogController.cs`,
one registration. Client: `models.js` (seed + catalogue-aware helpers, same signatures),
`modelCatalogStore.js`, `ModelSelector.jsx`, `ModelCatalogModal.jsx`, `ChatContext` /
`Chat.jsx` / `PinnedAgent.jsx` read the live default, i18n, styles. Tests: 8 xunit, node
tests, a UI shot test.
