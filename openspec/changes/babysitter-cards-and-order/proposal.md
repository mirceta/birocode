# Babysitter tab: most recently active agents first, and each agent's Kanban cards

## Why

The Operator uses the Babysitter tab to see the agents he is working with right now. The
first version sorted the worst state first, so an agent asleep for three days sat above the
one that stopped two minutes ago. He also wants to see, per agent, which Kanban cards it is
part of, so a stopped agent can be read against the work it was given.

## What Changes

- The table is ordered by time asleep, shortest first: working agents on top, then the agent
  that stopped most recently, idle and unknown rows last.
- A new **Cards** column lists the open Kanban cards the agent is an assignee of (every
  column except Done), with the card's reference, title and column.
- The agent is a button with the same live status dot, colours and mark as on the Kanban and
  the Status tab; the state badge sits under it instead of in its own column.
- Rows are shorter: "what is going on" is one icon, and last turn, asleep-for and loop are one
  line each, with the words and exact dates on hover.
- The cards column is first, capped in width, and a title may run to two lines.

## Impact

Client only: `client/src/manage/BabysitterTab.jsx`, `babysitterModel.js`; the cards come from
the board the dashboard already loads (`GET /api/taskgraph`). `events-app/manage/` rebuilt.
