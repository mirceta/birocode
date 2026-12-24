## 1. This slice

- [x] 1.1 Store: `To`, `Brief`, `GroupId`, target pin, `Delivery*`, mode `send`; `ApprovedUndelivered` skips it; waiting rows exempt from the trim.
- [x] 1.2 `request_arch(tasks)`: validation, one row per task, a shared group; pull parser and row view carry the fields.
- [x] 1.3 `ArchAgentService.SendAsWritten`: envelope, approve, deliver, the outcome mapping, re-confirm, cancel, the tick retry.
- [x] 1.4 Routes: approve with `mode: "send"`, `deliver`, `cancel`.
- [x] 1.5 Requests tab: recipient, brief, "Send as written" as the default action, delivery state, deliver now, cancel.
- [x] 1.6 `my_requests` shows the delivery state.
- [x] 1.7 Unit tests; `dotnet test`, `npm test`, both bundles, `openspec validate --strict`.
- [x] 1.8 Isolated harness with a fake CLI: a brief delivered to a free agent; a busy agent waits then gets it.

## 2. Later slices (not in this change's code yet)

- [ ] 2.1 Peer contract: request id + at-most-once on the peer send route, a kind that skips the arch "answered" stamp, a reply lookup.
- [ ] 2.2 The approve card in the asking agent's dock.
- [ ] 2.3 The answer stored on the row and passed back to the asker.
- [ ] 2.4 Babysitter state word in `my_peers`.
