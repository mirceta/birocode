# Design — kanban-drop-agent-leg

## D1. One pure model: `kanbanDrop.js`

Everything that decides is in `client/src/components/taskgraph/kanbanDrop.js`, DOM-free and
node-tested: the payload shape (`agentDragPayload`), the transport checks (`hasAgentDrag`,
`readAgentDrop`), the plan (`planAgentDrop`) and the result sentence (`doneMessage`). The
board only executes the plan; Fleet Status only writes the payload.

## D2. Transport: a dedicated MIME type plus an in-page register

The chip writes `application/x-birocode-agent` = JSON `{ sourceId, repoId, handle, name,
machine }` (and `text/plain` = the handle, for anything else). The board recognises an agent
drag by that type alone, so card moves (`text/task-id`) and agent drops never collide.

Chrome's protected mode hides `getData()` during `dragover`, so hover feedback cannot read the
payload from the event. The module keeps a register (`beginAgentDrag` / `endAgentDrag` /
`currentAgentDrag`) that the chip sets on dragstart and clears on dragend; the board reads it
while hovering. In the same document (panes) the feedback names the agent; from a foreign
window the register is empty and the feedback speaks generically ("this agent"), while the
drop itself reads the real payload from the dataTransfer. Both ways reach the same plan.

## D3. The plan

| pointer over | card state | plan |
|---|---|---|
| a card | external owner | `refuse` — "#ref is owned by X (external) — not ours to assign" |
| a card | manual | `refuse` — "#ref is manual — … the board does not add legs to it" |
| a card | agent already a leg (same `sourceId\|repoId` key) | `noop` — "already a leg — nothing changed" |
| a card | otherwise | `add-leg` |
| a column, no card | — | `create-card` title `DEFAULT`, status = column |
| nothing | — | `refuse` with the how-to |

External wins over manual when both are set. Legacy single-assignee cards (`repoId` without
`assignees`) count their `repoId` as a leg.

## D4. Execution — existing endpoints only, never dispatch

- `add-leg`: `POST /api/taskgraph/nodes/{id}/assign { assignees:[leg], mode:'add', by:'human' }`
  — the controller's `add` branch is `AddAssignee`, the same call the arch's `assign_task`
  mode add funnels into; a present leg is a no-op server-side too.
- `create-card`: `POST /api/taskgraph/nodes { title:'DEFAULT', createdBy:'human' }`, then
  `PATCH …/{id} { status }` when the column is not `todo` (the operator PATCH, unclamped),
  then the same assign call. The new card is opened and flashed.
- No call to `…/dispatch`. The result banner says "no ping was sent".

## D5. Feedback

- Hover: `kb__card--agent-over` / `kb__card--agent-refuse` on the card, `kb__col--agent-over`
  + a `kb__ghost` "＋ DEFAULT · <plan>" row on the column, and a `kb__drop--hover` banner above
  the board (`data-drop-hint=<kind>`, `data-drop-hint-card`, `data-drop-hint-column`).
- Result: a `kb__drop--<kind>` banner (`data-drop-result=added|created|noop|refuse|error`)
  that auto-clears after nine seconds or on ✕; the card flashes (accent) or, when refused,
  flashes red (`kb__card--refused`).
- The chip: `cursor: grab`, dimmed + dashed while in flight (`fs__chip--dragging`), and its
  title says what dragging does.

## D6. Event plumbing

A card's `dragover`/`drop` call `stopPropagation` only when the drag is an agent, so a card
move still bubbles to the column exactly as before. `dragleave` ignores moves between a
target and its own children (`currentTarget.contains(relatedTarget)`), so the outline does not
flicker over a card's buttons.
