# Tasks — kanban-drop-agent-leg

## 1. Model
- [x] 1.1 `components/taskgraph/kanbanDrop.js`: MIME type, payload, transport checks, in-page register, `planAgentDrop`, `doneMessage` (D1–D4)
- [x] 1.2 `kanbanDrop.test.mjs` — payload (self / peer), transport, register, add-leg, noop, legacy repoId, manual / external refusal, create DEFAULT, foreign-window hover, done messages; registered in `client/package.json`

## 2. Drag source
- [x] 2.1 `manage/FleetStatus.jsx` AgentChip: `draggable`, dragstart writes the payload + register, dragend clears; title mentions the gesture; `data-drag-agent` / `data-drag-source`
- [x] 2.2 `manage/manage.css`: grab cursor, in-flight state

## 3. Drop targets
- [x] 3.1 `KanbanBoard.jsx`: hover plan + feedback on cards and columns, drop execution (assign mode add / create DEFAULT + PATCH status + assign), result banner, flashes; card moves untouched
- [x] 3.2 `kanban.css`: outlines, ghost card, banner, refused flash
- [x] 3.3 `UiModeContext`: `kanbanAgentDrop: 'advanced'`

## 4. Verification
- [x] 4.1 `npm --prefix client test` green; `events-app/manage` rebuilt
- [x] 4.2 Browser E2E on an isolated instance (`client/tests/ui/e2e-kanban-drop.mjs`): panes layout with Status + Kanban side by side; drop onto a card adds the leg (no dispatch); drop again → "already a leg"; drop onto a column creates DEFAULT in that column with the leg; manual + external cards refuse; screenshots in `docs/screenshots/kanban-drop-*.png`
