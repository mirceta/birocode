## 1. Measure

- [x] 1.1 Reproduced in a headless Chrome on an isolated harness with a fake CLI: 12 tabs, one agent mid-turn — 7 sockets, an idle tab's request waits 67 s.
- [ ] 1.2 The same look on the Operator's computer (dev tools "Stalled"), and SharedWorker on the Operator's phone browser.

## 2. Broker and stream

- [x] 2.1 `client/src/api/streamBroker.worker.js` (SharedWorker), emitted as a chunk of each bundle.
- [x] 2.2 `chatStreamHub.js` sends subscriptions to the broker; the per-page hub stays as the fallback and takes over subs the broker hands back.
- [x] 2.3 Ping with the tab's full sub list, reconcile, goodbye on `pagehide`, silent tabs dropped.
- [x] 2.4 `brokerModel.js` (grouping, routing, reconcile, stale tabs) with `brokerModel.test.mjs` (5).

## 3. Send without a held connection

- [x] 3.1 `ChatContext` drops the `POST /api/chat` response after the first event and follows the run over the shared stream; unchanged when the shared stream is unavailable. No server change.

## 4. Shared polls — not built

- [ ] 4.1 `usePoll` and the broker's poll table.
- [ ] 4.2 Move the highest-traffic polls.
- [ ] 4.3 `401` in the broker stops its polls and signals the tabs.

## 5. Verify

- [x] 5.1 `npm test` (438), both bundles, `openspec validate --strict`. No server code changed.
- [x] 5.2 Headless Chrome, isolated harness, fake CLI: 12 tabs / one agent mid-turn — sockets 7 → 4, idle tab's request 67 s → 3 ms; a second tab joined to the same worker gets the run from seq 1 with no gap and keeps receiving after the sending tab is closed.
- [ ] 5.3 Four different agents mid-turn in four tabs (the test could only steer tabs to one agent).
- [ ] 5.4 On the Operator's computer after deploy: the acceptance of the handoff. A real agent turn (the fake CLI emits text only, no tool steps).
