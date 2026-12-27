## 1. Build

- [x] 1.1 `headerLayout.js`: layouts, storage key + event, `presentSections`, `planHeader`, `placedSections`, `summaryParts`, `gitChipText`.
- [x] 1.2 `HeadPopover.jsx` (button + panel, Escape / outside close, aria) and `HeaderLayoutPicker.jsx` (⊞, radio list, names + descriptions from i18n).
- [x] 1.3 `PinnedAgent.jsx`: section render functions with `bare` variants, `renderHead()` for the six layouts, `renderRail()`, layout state synced by storage + event, `data-head-layout` on the view.
- [x] 1.4 `dashboard.css`: head container, columns grid + container query, toolbar, summary, rail, merged lane row, popover and picker styles; chat-max hides the rail too.
- [x] 1.5 i18n en + tr: picker label / hint / default, six names + descriptions, menu labels.
- [x] 1.6 Understanding app for this change (schematics, real screenshots, measurements, five further ideas drawn but not built).
- [x] 1.7 Compact layouts fold the bar + loop + briefing rows into one row (`foldsTopRows`, `.phone__top`, dropdown popovers); Classic unchanged.

## 2. Verify

- [x] 2.1 node `headerLayout.test.mjs` (20): six layouts, every present section placed once per layout, absent sections not placed, layouts pairwise different, unknown → classic, storage round-trip (classic removes the key), summary / chip texts. `npm --prefix client test` 461/461 green; `vite build` OK.
- [x] 2.2 Headless Chromium on the isolated preview harness (`.preview-test/header-measure.e2e.mjs`) at 1366×768, 1920×1080 and 1000×700: per layout the header height, all six sections present (`data-head-section` ∪ `data-head-sections`), no horizontal overflow, one-click reachability (git popover → git block, 🧠 → understanding button, ⋯ menu, Local apps ▾, Expand → git actions + lanes), the picker applies / persists across reload / works by keyboard (Tab to ⊞, Enter, arrow + Enter), no browser errors; the folded top row stays 35 px with the loop and briefing popovers opening as dropdowns (mouse and Enter). Screenshots in `screenshots/`.
- [ ] 2.3 `openspec validate --strict` (CLI not installed on this machine).

## 3. Ship

- [x] 3.1 PR #215 to main with the measurements and screenshots.
- [x] 3.2 The Operator chose Columns (2026-12-27): made the default; deployed to live on SPACEX1 with `swap.ps1` on the Operator's word (branch contains origin/main; PR still open for the merge).
