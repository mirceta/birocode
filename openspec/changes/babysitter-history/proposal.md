# Babysitter: a History mode that shows when each agent was working

## Why

The Babysitter tab shows the present: who is asleep now and since when. The Operator also
wants to look back over a period and see, per agent, when it was being used and when it sat
idle — the same rows, with a timeline in place of the current data.

## What Changes

- A switch at the top of the tab: **Active** (today's table) or **History**.
- In History the rows and their order stay; the data cells give way to a **timeline** for a
  chosen window (last 6 h, 12 h, 24 h, 3 days, 7 days): black where the agent was running a
  turn, white where it was not, with a time axis in the header and the time worked (and its
  share of the window) at the end of the row. Hovering a black part shows its start, end and length.
- The data is the run ledger the harness already keeps (`activity.jsonl`: one start and one
  finish per run). Nothing new is recorded and nothing is sent to an agent.
- Each harness answers for its own agents (`GET /api/arch/peer/babysit/history`); the hub adds
  one read per fleet machine, in parallel (`GET /api/babysitter/history?from=&to=`). A machine
  on an older build shows "no history" on its rows.

## Limits

- A run that was cut (a restart or deploy killed the harness mid-turn) has a start and no
  finish; its length is unknown, so it is not drawn. A run still going is drawn up to now.
- "Working" means a turn was running. Time between two turns of a loop is white.

## Impact

Server: `Services/Babysitter/BabysitterHistory.cs`, two routes, one fleet read. Client:
`BabysitterTab.jsx`, `babysitterModel.js`. Needs a deploy; other machines need this build to
answer the hub.
