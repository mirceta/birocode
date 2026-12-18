## 1. Build

- [x] 1.1 Compact card: title row, assignees and a brief line; sections only when opened or when "expand all" is on.
- [x] 1.2 Toolbar toggle "Expand all cards / Compact cards", kept per browser (`kb.expandAll`).
- [x] 1.3 Inline Resolve on a compact needs-human card.

## 2. Verify

- [x] 2.1 `npm --prefix client run build` clean.
- [x] 2.2 Headless on an isolated harness (:5200, live board data copy): `.preview-test/kanban-compact-check.mjs` — 12/12; compact average 173 px vs 488 px full.

## 3. Ship

- [ ] 3.1 Deploy the branch to live on the Operator's word; Operator checks it in production.
- [ ] 3.2 PR; merge on the Operator's word.
