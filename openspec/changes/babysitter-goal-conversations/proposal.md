## Why
The Babysitter tab lists every repo agent at work, but a running goal conversation is not on it, so the Operator cannot follow a goal from the same place as the agents.

## What Changes
- The Babysitter tab lists the goal conversations at work (this harness's arch) above the agent rows.
- Each has a button; a double-click opens that goal conversation (the dashboard's Subagents tab with it selected).
- Glasses Desk opens such a request in the main pane of its own screen, where agents open.

## Impact
- `client/src/manage/BabysitterTab.jsx`, `babysitter.css`; `glasses-app` (`MainActivity.ownOpenUrl`). No server change.
