## 1. Build

- [x] 1.1 Compact card: title row, assignees and a brief line; sections only when opened or when "expand all" is on.
- [x] 1.2 Toolbar toggle "Expand all cards / Compact cards", kept per browser (`kb.expandAll`).
- [x] 1.3 Inline Resolve on a compact needs-human card.
- [x] 1.4 Management dashboard bundle rebuilt (`build:manage` -> `events-app/manage/`) - missed in the first deploy, so the dashboard still showed full cards.
- [x] 1.5 Compact brief shows the Board check word only when it is not Honest.

## 2. Verify

- [x] 2.1 `npm --prefix client run build` clean.
- [x] 2.2 Headless on an isolated harness (:5200, live board data copy): `.preview-test/kanban-compact-check.mjs` — 12/12; compact average 173 px vs 488 px full.

- [x] 2.3 Live Management dashboard looked at in the Operator's browser (2026-12-18): compact cards, needs-human card flagged with Resolve.

## 3. Ship

- [x] 3.1 Deployed to live 2026-12-18 on the Operator's word.
- [ ] 3.2 PR; merge on the Operator's word.
