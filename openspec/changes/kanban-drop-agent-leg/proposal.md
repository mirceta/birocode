# kanban-drop-agent-leg — drag a repo agent from Fleet Status onto the Kanban

Fleet task ac87c895bb9a4353b07e277397baf573 (assigned by the arch, 2026-12-18).

## Why

Adding a repo agent as a leg of a card today means opening the card, finding the agent in
the leg form's dropdown and submitting. The Status tab already shows every agent of the
fleet as a button, and the management app can show Status and the Kanban side by side
(openspec management-app-panes) — but the two views do not talk: nothing can be dragged
from one to the other. The Operator wants the obvious gesture: pick the agent up on Status,
drop it on the card (or on an empty column to start a card for it).

## What Changes

- **Fleet Status agent chips are drag sources.** A chip carries the leg's coordinates
  (`sourceId` = the machine's source, null for this harness; `repoId`) plus labels, in a
  dedicated dataTransfer type, so the drag works across the management app's panes and
  between two browser windows.
- **Kanban cards and columns are drop targets** for that type only (card moves keep their own
  `text/task-id` channel):
  - onto an existing card → the agent is added as a **leg** (the assign endpoint, mode `add`
    — the same operation as the arch's `assign_task` mode add); if it already is a leg,
    nothing changes and the board says so;
  - onto a column but not a card → a **new card titled exactly `DEFAULT`** is created in that
    column (status = the column) and the agent is added as its leg; the new card opens and
    flashes;
  - a **manual** card or an **external-owner** card refuses the drop and shows the reason.
- **Clear feedback**: while hovering, the receiving card (dashed accent outline) or column
  (dashed border + a ghost "＋ DEFAULT" card) is marked and a banner above the board says what
  the drop will do; a refusing card is outlined red with the reason. After the drop the banner
  says what happened (added / created / already a leg / refused / failed).
- **The drop only adds a leg**: nothing is dispatched or pinged. The leg records machine +
  repo, so an agent on another machine works the same way.
- The feature is **Advanced** mode (`kanbanAgentDrop` in the UI-mode capability map).

## Side by side today

The management app's **panes** layout (`?layout=panes`, or the layout toggle) renders Status
and the Kanban next to each other in one document; that is where the drag lives. The drag
also works between two browser windows of the dashboard (Status in one, Kanban in another)
because the payload travels in the browser's own dataTransfer.

## Impact

- Client only: `components/taskgraph/kanbanDrop.js` (new, pure, tested),
  `KanbanBoard.jsx`, `kanban.css`, `manage/FleetStatus.jsx`, `manage/manage.css`,
  `context/UiModeContext.jsx`. No new backend route: the drop composes the existing
  `POST /api/taskgraph/nodes`, `PATCH /api/taskgraph/nodes/{id}` and
  `POST /api/taskgraph/nodes/{id}/assign`.
- `events-app/manage/` (the committed management bundle) rebuilt.
