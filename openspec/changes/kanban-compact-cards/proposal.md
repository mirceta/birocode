# Kanban cards are compact until opened

## Why

On the management board every card showed all of its sections all the time (Progress, Legs,
Board check, Owner, Agent, Links). A card was about 490 px tall on average, so only two or
three fit in a column and the Operator could not survey the board. The Operator asked for the
Board check and the Agent section to be seen only in the expanded view, with the card
collapsed to its top part by default.

## What Changes

- A card is **compact by default**: the title row, the assignee chips and one brief line
  (current step, Board check word, legs / owner / agent-attention markers).
- Clicking a card opens it as before; an open card shows every section plus the detail editor.
- A toolbar toggle **Expand all cards / Compact cards** shows every section on every card;
  the choice is kept per browser.
- A card that needs a human keeps its inline **Resolve** control while compact
  (the `kanban-card-sections` promise "without opening the card" still holds).
- Narrows `kanban-card-sections`: the labeled sections are the card's *opened* view.

## Impact

- Code: `client/src/components/taskgraph/KanbanBoard.jsx`, `kanban.css`. No server change.
- Check: `.preview-test/kanban-compact-check.mjs` (isolated harness on :5200).
- UI mode: the board is already an Advanced-mode surface; nothing new in Basic.
