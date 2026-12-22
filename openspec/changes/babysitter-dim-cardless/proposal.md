# Babysitter: agents on a Kanban card stand out

## Why

The Operator looks at the Babysitter tab for the agents that carry planned work. Agents on no
Kanban card had the same visual weight, so the ones that matter did not stand out.

## What Changes

- A row whose agent is on no open Kanban card is washed out (faded, its agent button
  desaturated) until it is hovered or opened.
- A row whose agent is on at least one open card keeps full contrast, with a slightly larger,
  lifted agent button.

## Impact

Client only: one class per row in `BabysitterTab.jsx`, rules in `babysitter.css`. Both bundles rebuilt.
