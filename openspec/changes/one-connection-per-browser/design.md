# Design

## Measure first (task 1 — nothing is designed around a guess)

The handoff could not show how many of the six sockets were busy streams and how many idle
keep-alive. Before code: on the Operator's computer, with 8 harness tabs and several agents
mid-turn, read Chrome dev tools → Network (requests in "Stalled") and `chrome://net-export`.
Expected if this proposal is right: N `stream-multi` plus N `POST /chat` pending for N running
agent tabs. If the sockets turn out to be mostly idle keep-alive, items 1 to 3 still reduce
traffic but would not be the cause, and this change stops for a rethink.

## D1 — SharedWorker, not a leader tab

| | SharedWorker | Leader tab (Web Locks + BroadcastChannel) |
|---|---|---|
| Closing a tab | nothing happens; the worker is in no tab | if it was the leader: a new election, a reconnect, a gap |
| Hidden for minutes | not throttled like a background tab | Chrome throttles a hidden tab's timers heavily; the leader's polls would starve every visible tab |
| Complexity | one script, message ports | election, hand-over of stream watermarks, split-brain cases |
| Support | desktop Chrome, Edge, Firefox, Safari 16+ | wider |

The SharedWorker meets requirement 4 ("the others recover on their own") by construction, and
the throttling of a hidden leader is a real failure mode for exactly the Operator's setup (many
tabs, most of them hidden). So: SharedWorker, with **today's per-tab behaviour as the fallback**
instead of a second sharing mechanism.

**On the phone:** support for SharedWorker in mobile browsers is uneven and I have not
verified it for the Operator's phone — it will be checked on the device, not assumed. It does
not decide the design: a phone has one or two harness tabs, the cap is not reached there, and
without a SharedWorker the page behaves exactly as today.

## D2 — What the broker is

`client/src/broker/worker.js`, built as its own entry to a fixed URL at the harness root and
loaded by both bundles as `new SharedWorker(url, { name: 'harness-conn-v<N>' })`. `<N>` is a
protocol number in the source: a page from a new build never talks to a worker from an old one,
they simply do not share. Same origin covers the studio (`/studio`), the Management dashboard
(`/api/localview/<self>/app/events-feed/manage/`) and docks embedded in the dashboard.

It holds: one `stream-multi` connection (the code of today's `chatStreamHub.js`, moved);
a table of polls `{path, repo header, interval} → subscribers`; a fetch queue of width 1.
Cookies ride the worker's fetches as they do a page's (same origin). The repo is sent per
subscription, as the `X-Repo-Id` header is today.

Tab death: a port has no close event, so tabs send a heartbeat and the broker drops a tab's
subscriptions after three missed ones; a tab also says goodbye on `pagehide`.

## D3 — Polls

`usePoll(path, ms, { repoId })` replaces a `setInterval` + `apiGet` pair. The broker fetches a
path once per interval for all subscribers and keeps the last body, so a tab that subscribes
late gets a value at once. A subscription counts only while its tab is visible; with no visible
subscriber a poll pauses. Moved in order of measured traffic, not all 89 at once — each move is
a few lines and independently shippable. Timers that only redraw a clock are not polls and stay.

## D4 — Send

Today `POST /api/chat` starts a detached run and then streams it as the response. New: with
`"detach": true` in the body the server answers `{ accepted, sessionId, seq }` and closes; the
client subscribes that run through the broker from `seq`. Without the flag the server behaves
as today, so a page from the previous build and the per-tab fallback keep working.
To verify while building: that no event can be missed between the response and the subscribe
(the run's buffer replays from a watermark, which is what a reattach already relies on).

## D5 — Budget

| Holder | Connections |
|---|---|
| Broker: the stream | 1 |
| Broker: polls, one at a time | 1 |
| Left for all tabs' clicks, saves, loads | 4 |
| Terminal / loop-eval stream, only while that page is open | 1 each |

## D6 — Failure

- Worker cannot be created, or does not answer its first message in 2 s: the tab uses the
  per-tab path for the rest of its life and logs one line.
- Stream fails in the worker: the worker retries as `chatStreamHub` does today; after five
  failures it tells every tab to fall back, as today's hub does within a page.
- A `401` on any broker request: the broker stops every poll and tells the tabs, which show the
  sign-in screen. (This also ends the day-long `401` polling for tabs that use the broker.)

## Steps, each usable alone

1. Measure. 2. Broker + stream (acceptance: the idle connection count). 3. Send detach
(acceptance: agents mid-turn hold no slot per tab). 4. Polls, by traffic.

## Next to this (not bundled)

A signed-out tab polled and got `401` about twice a second for over 25 hours. A tab that gets
`401` should stop polling and show the sign-in screen whether or not it uses the broker. That
deserves its own small change (`stop-polling-on-401`); D6 covers only broker traffic.

## Not checked

- That peer agents' tabs open at the peer's own address: read in `manage/harnessLink.js`
  (`agentWorkerHref` builds on the peer's registered address), not observed in a browser. The
  phone remote does relay peer calls through this origin (`/api/remote/relay/…`).
- The split of the six sockets (see "Measure first").
- SharedWorker on the Operator's phone browser.

## As built (2026-12-23) — where the code differs from the plan above

- **Measured, in a headless Chrome instead of on the Operator's computer.** 12 harness tabs in
  one browser, one agent mid-turn (a fake CLI that talks for 90 s), on an isolated harness.
  Before: 7 sockets held, and a plain `GET /api/health` from an idle tab waited **67 s** (twice).
  After: 4 sockets, the same request took **3 ms**. So the cause is confirmed for streams; the
  Operator's own computer was still not looked at.
- **D2: the worker is not at a fixed URL.** Vite emits it as a hashed chunk of each bundle
  (`new SharedWorker(new URL('./streamBroker.worker.js', import.meta.url))`). Consequences: the
  studio tabs share one worker and the Management dashboard has its own, so a browser holds at
  most two streams, not one; and a new build is a new URL, so two builds never share a worker
  without a version in the name.
- **D4: no server change.** The run is already detached, and a dropped response only ends that
  attachment (`ChatController.AttachAsync`). So the page drops the `POST /api/chat` response
  itself once the first event has arrived and follows the run over the shared stream from its
  watermark. Works against an older harness too. No `detach` flag, no `chat` delta spec.
- **One wire entry per run, not per subscription.** Twelve tabs watching one run are one entry
  at the lowest watermark; the broker drops for each tab the events it has already seen.
- **A broker that gives up is temporary.** After five failures it hands the subscriptions back
  to the tabs (each then uses its own connection for those runs) and takes new ones again after
  a minute. Only a 404 / 400 from the server turns the shared path off for good.
- **Tab liveness** is a ping every 5 s carrying the tab's full list of subscriptions, which the
  broker reconciles; a tab silent for 150 s is dropped (a hidden tab's timers may fire once a
  minute). A tab that gets no answer to three pings goes back to its own connection.
- **Not built:** shared polls (D3), the broker's own connection limit for polls (D5), the 401
  rule (D6, third bullet).
