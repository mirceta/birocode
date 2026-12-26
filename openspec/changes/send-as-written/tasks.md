## 1. This slice

- [x] 1.1 Store: `To`, `Brief`, `GroupId`, target pin, `Delivery*`, mode `send`; `ApprovedUndelivered` skips it; waiting rows exempt from the trim.
- [x] 1.2 `request_arch(tasks)`: validation, one row per task, a shared group; pull parser and row view carry the fields.
- [x] 1.3 `ArchAgentService.SendAsWritten`: envelope, approve, deliver, the outcome mapping, re-confirm, cancel, the tick retry.
- [x] 1.4 Routes: approve with `mode: "send"`, `deliver`, `cancel`.
- [x] 1.5 Requests tab: recipient, brief, "Send as written" as the default action, delivery state, deliver now, cancel.
- [x] 1.6 `my_requests` shows the delivery state.
- [x] 1.7 Unit tests; `dotnet test`, `npm test`, both bundles, `openspec validate --strict`.
- [x] 1.8 Isolated harness with a fake CLI: a brief delivered to a free agent; a busy agent waits then gets it.

## 2. Other machines and the answer

- [x] 2.1 Peer contract: attempt id + at-most-once ledger on the turn start, kind `brief` (no "answered" stamp, no assignment), the reply lookup; older peers keep working.
- [x] 2.3 The answer stored on the request, shown, relayed once to the asker; delivery state and answer pushed to the asker's machine.

## 3. Where the Operator and the agents see it

- [x] 2.2 The approve card in the asking agent's dock (embedded dock chat included).
- [x] 2.4 Babysitter state word in `my_peers`.

## 4. Measurement

- [x] 4.1 The self-verified loop records (48 on 2026-12-25): 30 verdicts readable, 21 name an unchecked part; 9 had a later Operator prompt, 4 of them asking whether it was really done. Table in the Understanding app (Final plan · built). The work of the loops was not redone.
- [x] 4.2 Understanding app: the Final plan tab opens with what is built, the state diagram of one brief, the checks, the gaps and the steps that need the Operator.

## 5. The message log

- [x] 5.1 `TrafficLog.Build` + `GET /api/arch/traffic`: briefs, answers, arch tasks and requests to the arch from the request store and the send audit; no doubles for a brief's own delivery.
- [x] 5.2 Repo Agent Requests tab: "To decide" / "Message log" switch; tiles, busiest pairs, kind and agent filters, a row per message with arrived / replied, the exact text and the reply on click.
- [x] 5.3 Tests (1200 server, 444 client), both bundles, headless check on the isolated harness with seeded traffic.

## 6. The approval switch (the Operator's decision of 2026-12-25)

- [x] 6.1 Store: the switch (off by default, cap per asking agent per hour, who changed it and when), `AutoRefusal` (cap, return leg), the note on a held task.
- [x] 6.2 Tick: with the switch on, a pending task between agents in scope is approved as `auto@<hub>` and delivered; others keep waiting with the reason.
- [x] 6.3 Requests tab: the switch with a confirmation that names what it allows and what it cannot stop; "sent without approval" on the card and in the message log.
- [x] 6.4 Tests (1203 server, 444 client); isolated harness: off → nothing moves; on → one brief sent and answered by itself, the capped one, the return leg and the out-of-scope one held with their reasons, a plain request still pending.

## 7. What the first real fan-out showed (2026-12-26, hub → razvoj2016, laptop_pisarna, spacex)

- [x] 7.1 Fix: the same brief for several recipients is one task each (three collapsed into one).
- [x] 7.2 Fix: a recipient outside the hub's scope is refused before the decision is spent; its label no longer doubles the machine.
- [x] 7.3 The asking agent is told when its brief is not through (failed, needs re-confirm, waiting 30 min), once per state.
- [x] 7.4 `my_requests(withdraw: id)`: the asker takes back a pending request or an undelivered brief; a withdrawal on the asker's machine stops the hub's copy.
- [x] 7.5 An undelivered brief expires 12 hours after its last attempt; the card shows the attempt's age.
- [x] 7.6 Tests: 1208 server, 444 client. Real run: three briefs delivered 1.4–2.6 s after the click, answers stored 48–57 s later; two briefs to out-of-scope agents failed with the reason shown.

## Evidence

- `dotnet test`: 1199 pass (14 new: `SendAsWrittenTests`). `npm test`: 441 pass (3 new: `requestApprovalsModel.test.mjs`). Both bundles built. `openspec validate send-as-written --strict`: valid.
- Isolated harness (`.preview-test/start-preview.sh`, fake CLI, own data folder, port 5200):
  free agent → delivered, transcript text equals the brief; busy agent → waiting → delivered on the tick; cancel → never sent;
  unknown recipient / plain request → refused, still pending; same attempt id twice on `POST /api/arch/peer/send` → second answers `duplicate`, no turn;
  answer read ~30 s after the receiver's turn and delivered to the asker; Requests tab and the approve card (plain chat, embedded dock chat, hidden in Basic mode, one poll per page) driven headless.
- Not shown by that harness: a send between two real machines, a peer on an older build, `my_peers` through the MCP route (unit-tested only).
