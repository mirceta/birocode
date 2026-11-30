## 1. Build

- [x] 1.1 `ModelCatalogService` (seed with Fable 5.2 + the 5.5 family, default Fable 5.1; `Normalize`; `models.json`), `ModelCatalogController` (`GET`/`PUT /api/settings/models`), registration.
- [x] 1.2 `models.js`: `SEED_MODELS`, `STATIC_CATALOG`, `groupsOf`, catalogue-aware `defaultModelFor` / `effectiveModelFor` / `prettyModel` / `codexModels` / `rememberCustomModel` (same signatures), `normalizeCatalog`, `moveEntry`.
- [x] 1.3 `modelCatalogStore.js` (lazy fetch, save + emit, `useModelCatalog`).
- [x] 1.4 `ModelSelector`: groups from the live catalogue, `(default)` mark, "Manage models…" entry; `ModelCatalogModal` (add · edit · remove · reorder · default · save).
- [x] 1.5 `ChatContext`, `Chat.jsx`, `PinnedAgent.jsx` read the live default; i18n (en, tr); styles.

## 2. Verify

- [x] 2.1 xunit `ModelCatalogServiceTests` (8): seed + default, clean/derive/persist, bad ids refused without writing, duplicates / empty / too many, default inside the list, corrupt file leaves the seed in memory.
- [x] 2.2 node `models.test.mjs`: seed membership + default, live-catalogue groups / default / recents, `normalizeCatalog`, `moveEntry` (the earlier catalogue tests unchanged).
- [x] 2.3 UI shot `shot-model-catalog.mjs`: seeded family offered, Manage opens, add → Save PUTs the whole list and the open dropdown follows without a reload, pick posts the exact id, remove persists across a reload, default mark on Fable 5.1.
- [x] 2.4 CLI: `claude -p --model <id>` answered for claude-fable-5-2, claude-opus-5-5, claude-sonnet-5-5, claude-haiku-5-5; a made-up id → `unrecognized_model`.
- [ ] 2.5 Live dashboard (needs the Operator's session): add a model in the dialog, pick it in a repo chat and the arch chat, send one message each, remove it, reload.

## 3. Ship

- [ ] 3.1 PR with screenshots; merge + deploy on the Operator's word.
