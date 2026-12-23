# One harness connection per browser, however many tabs are open

Status: **steps 1 to 3 built on 2026-12-23** on the Operator's word (shared stream, send without a
held connection); shared polls (step 4) are not built. Written from
`handoff-browser-connection-cap.md`.

## Why

The Operator works from another computer in Chrome with the Management dashboard and many
agent tabs open. The UI wedges: clicks, saves and panel loads hang while the harness itself
answers in 0.2 s. A browser allows 6 connections per plain-HTTP origin, **shared by every tab**.
Measured on 2026-12-23: that computer held exactly 6 sockets to `:5099` for the whole sample.

`reduce-connection-appetite` (August) fixed this for one tab: one multiplexed stream instead of
one per conversation. It did not fix it for many tabs, because everything it built is per page:

| What holds a slot | Today | Read in |
|---|---|---|
| Live updates of running agents | one `stream-multi` connection **per tab** | `client/src/api/chatStreamHub.js` (module state) |
| A prompt sent from a tab | the `POST /api/chat` response stays open **for the whole turn** in that tab | `ChatContext.jsx` (`apiStream('/chat', …)`), `ChatController.cs` |
| Polling | every tab runs its own set: 89 timers in 66 files, about 20 in a studio tab | `setInterval` across `client/src` |
| Big-screen listener | one request a second per tab that is a big screen | `components/remote/useBigScreen.js` |
| Other streams | terminal, loop-eval runs, and the per-run fallbacks, each its own connection | `Terminal.jsx`, `TestInventoryView.jsx`, `useArchStream.js` |

The second row was not in the handoff and may be the larger half: a tab that sent a prompt
holds a slot until that turn ends, on top of its stream. Six agents started from six tabs is
six slots before a single poll.

## What Changes

1. **A connection broker shared by all tabs** (a SharedWorker, `harness-conn`): it owns the one
   `stream-multi` connection for the whole browser and fans events out to the tabs that
   subscribed. Tabs no longer open their own stream.
2. **Shared polls**: a tab asks the broker for "this path every N seconds"; the broker fetches
   once per interval however many tabs ask, and only while at least one asking tab is visible.
   Moved over in order of traffic, starting with the dock, runs, loops and fleet-status polls.
3. **A send no longer holds a connection**: `POST /api/chat` returns as soon as the run is
   accepted; the turn's events arrive over the shared stream. The run is already detached on
   the server, so this is a change to what the response carries, not to how a run executes.
4. **The broker limits itself** to 2 connections (one stream, one poll at a time), so tabs
   always find free slots for a click, a save or a panel load.
5. **No silent stall**: the broker lives in no tab, so closing any tab interrupts nothing. Where
   a SharedWorker is not available, or it fails, a tab falls back to today's per-tab stream and
   polls by itself and says so in the console.

Not in this change: HTTPS / HTTP-2, which would remove the cap but needs certificates on every
device — the future option, nothing more. The terminal and loop-eval streams stay as they are
(one each, only while that page is open). The tab that polls and gets `401` for a day is a
separate small change (see design, "Next to this").

## Capabilities

- `client-traffic` (delta): the budget becomes per browser, not per tab.
- `chat` (delta, to be written with the code): the send response.

## Impact

- Client: a new worker entry built once and loaded by both bundles (`client/dist` and
  `events-app/manage`); `chatStreamHub.js` becomes a thin client of it; a `usePoll` hook;
  `ChatContext` send path; the polls moved over.
- Server: `ChatController` send response (behind a request flag, so an older client keeps
  working); nothing else.
- Risk: high on the stream and send paths — every live chat goes through them. Mitigated by the
  untouched per-tab fallback, a protocol version in the worker's name (two builds never share
  one worker), and shipping in three steps, each usable alone.
