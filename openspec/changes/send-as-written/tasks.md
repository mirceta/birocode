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

- [ ] 2.2 The approve card in the asking agent's dock (embedded dock chat included).
- [x] 2.4 Babysitter state word in `my_peers`.

## 4. Measurement

- [ ] 4.1 The 47 self-verified loop records: did the "done" hold? Reported as a table.
- [ ] 4.2 Understanding app: the Final plan tab shows what is built.
