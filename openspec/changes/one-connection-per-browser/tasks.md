## 1. Measure (before any code)

- [ ] 1.1 On the Operator's computer, 8+ harness tabs, several agents mid-turn: dev tools
      "Stalled" requests and `chrome://net-export`; record how the six sockets split
      (stream-multi / pending POST /chat / polls / idle).
- [ ] 1.2 Check SharedWorker on the Operator's phone browser.
- [ ] 1.3 If 1.1 does not show streams and pending sends holding the slots: stop and revise.

## 2. Broker and stream

- [ ] 2.1 `client/src/broker/worker.js` as its own build entry at a fixed URL, loaded by both bundles; protocol version in the worker name.
- [ ] 2.2 Move the stream hub into the worker; `chatStreamHub.js` becomes its client; per-tab hub kept as the fallback.
- [ ] 2.3 Tab heartbeat and goodbye; subscriptions of a dead tab dropped.
- [ ] 2.4 Unit tests for the broker's subscription table and fallback signals (node, fake ports).

## 3. Send without a held connection

- [ ] 3.1 `POST /api/chat` with `detach: true` answers once the run is accepted; without it, unchanged. Tests.
- [ ] 3.2 `ChatContext` send path: detach + subscribe from the returned watermark; fallback keeps the streamed POST.
- [ ] 3.3 `chat` delta spec for the send response.

## 4. Shared polls

- [ ] 4.1 `usePoll` and the broker's poll table (one fetch per interval, visible subscribers only, queue width 1).
- [ ] 4.2 Move the highest-traffic polls (dock, runs, loops, fleet status, big-screen commands); the rest later, one by one.
- [ ] 4.3 `401` in the broker stops its polls and signals the tabs.

## 5. Verify

- [ ] 5.1 `dotnet test`, `npm test`, both bundles, `openspec validate --strict`.
- [ ] 5.2 Headless, real browser: 8 tabs in one context against an isolated harness with runs in flight — connection count idle and mid-turn, a save completes, closing a tab does not interrupt the others.
- [ ] 5.3 On the Operator's computer after deploy: the acceptance of the handoff.
