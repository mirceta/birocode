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

## Impact

Client only: `client/src/manage/BabysitterTab.jsx`, `babysitterModel.js`; the cards come from
the board the dashboard already loads (`GET /api/taskgraph`). `events-app/manage/` rebuilt.
