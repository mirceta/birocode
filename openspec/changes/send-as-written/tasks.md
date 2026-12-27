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
- [x] 5.2 Agent to agent tab (then "Repo Agent Requests"): "To decide" / "Message log" switch; tiles, busiest pairs, kind and agent filters, a row per message with arrived / replied, the exact text and the reply on click.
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

## 8. Picked up on the hub's peer (2026-12-26, laptop_pisarna, after the fan-out)

- [x] 8.1 `main` (5ec676d5: repo-agent tools, kanban drop, one connection per browser) merged in as 940f4dc1; both client test lists kept, the Management bundle rebuilt, the Understanding app stays on this explanation.
- [x] 8.2 Message log fixes found on the first real-turn run: the harness's delivery report to an asker is its own kind (`notice`, from `<hub>/harness`, approval `harness`) instead of an arch task from the arch; a withdrawn brief reads "withdrawn by the asker" instead of approved by its asker; a bare recipient on a pending or dismissed row carries the hub's machine like a delivered one does.
- [x] 8.3 Real-turn proof on an isolated twin of this build (real Claude Code turns, two repo agents of this machine, a ghost repo whose folder is missing): `.claudeweb-preview/live-a2a.mjs` via `a2a-live.ps1`, 14 of 14 checks, 174 s. Ask → approve as written → delivered word for word in 1.8 s → the receiver's one-line answer stored 34 s after the click → passed back to the asker in 37 s, both envelopes in the transcripts; a brief to the ghost repo fails with "folder is missing" and the asker gets the delivery report; the asker withdraws a pending brief and the row reads withdrawn; the approval switch on (cap 6/h) sends a brief as `auto@<hub>` 17 s after the ask, the answer is relayed; the receiver's return leg is held pending with the reason; the log lists both briefs, both answers and the notice.
- [x] 8.4 Tests: 1219 server, 440 client (8 pre-existing cancelled in `harnessHost.test.mjs`, same on `main`); both bundles; `openspec validate --strict`.

## 9. The scenarios, run for real (2026-12-27, the Operator's ask: "a visual tutorial of the agent-to-agent cases")

- [x] 9.1 `client/tests/ui/e2e-a2a-cases.mjs` (+ `seed-a2a-twin.mjs`, launcher `.claudeweb-preview/a2a-cases.ps1`): ten everyday scenarios driven end to end with real Claude Code turns of this machine's agents on an isolated twin; at every step it records what the asker's chat, the receiver's chat, Agent to agent (To decide / Message log) and the agent's own tool result showed, and screenshots the real page with the new thing outlined. Output `understanding-app/cases/` (cases.json + 42 jpg), merged per case so one can be rerun.
- [x] 9.2 Understanding app → Where we stand → **Scenarios**: renders that record as a step player per case (who did what, the texts, the pictures, the timings, the checks). 10 of 10 as expected on build 1c493010+: hand-over · busy receiver · dismissed · unknown handle · missing folder · out of scope · withdraw · two recipients · approval off with the cap · the return leg (held, approved by hand, "Deliver anyway" because the receiver was claimed).
- [x] 9.3 Found and fixed by the run: (a) the pre-send "the harness stopped while sending" placeholder was reported to the asker as a delivery report while the send was still in flight ("may or may not have arrived" about a brief delivered a second later) — `BriefsToReport` ignores that placeholder for 60 s (`InFlightGraceMs`), unit test; (b) a re-confirm reason is the Operator's card text ("you are working in X yourself"), which the asking agent read as about itself — the report now says whose words they are.
- [x] 9.4 Seen, not changed: a peer's brief shows under the actor label "ARCH" in the receiver's chat (it comes through the harness's send path); a receiver on its own branch that you last talked to needs "Deliver anyway" (by design, openspec arch-branch-handover).
- [x] 9.5 Tests: 1219 server (25 send-as-written), 440 client; `openspec validate --strict`.

## Evidence

- `dotnet test`: 1199 pass (14 new: `SendAsWrittenTests`). `npm test`: 441 pass (3 new: `requestApprovalsModel.test.mjs`). Both bundles built. `openspec validate send-as-written --strict`: valid.
- Isolated harness (`.preview-test/start-preview.sh`, fake CLI, own data folder, port 5200):
  free agent → delivered, transcript text equals the brief; busy agent → waiting → delivered on the tick; cancel → never sent;
  unknown recipient / plain request → refused, still pending; same attempt id twice on `POST /api/arch/peer/send` → second answers `duplicate`, no turn;
  answer read ~30 s after the receiver's turn and delivered to the asker; Requests tab and the approve card (plain chat, embedded dock chat, hidden in Basic mode, one poll per page) driven headless.
- Not shown by that harness: a send between two real machines, a peer on an older build, `my_peers` through the MCP route (unit-tested only).
- Real-turn run on an isolated twin of 940f4dc1+ (2026-12-26, this machine's two repo agents): notice to the asker, withdraw, the approval switch and the held return leg shown with real Claude Code turns (`.claudeweb-preview/live-a2a.json`). Still not shown: the 12-hour expiry (unit-tested only) and a request from another machine's agent to the hub (needs this build on both ends).
