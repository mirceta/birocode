# Babysitter: warn on agents that look after a recurring task

## Why

An agent that carries a recurring card has a long-running job to take care of. The Operator
sometimes forgets that and starts feature work on such an agent. The running agents' table
should make it obvious which agents those are.

## What Changes

- In the running agents' section, the row of every agent that is the assignee of at least one
  recurring card is painted with a yellow (warning) background.
- Not colour alone: the row also carries "⚠ recurring: <card titles>" under the agent, and the
  same sentence as a tooltip.

## Impact

Client only: `BabysitterTab.jsx`, `babysitterModel.js`, `babysitter.css`; the cards come from
`GET /api/recurring`, which the dashboard already polls. Both bundles rebuilt.
