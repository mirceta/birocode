# Tasks — honest-delivery

- [x] Cross-check on disk (read-only): dock 81439bee vs pointer 5acfe5fd (seeded 2026-10-18, transcript gone); the seven messages in no transcript; the CLI's "source conversation is missing" at every send.
- [x] Live-session resolver (dock → pointer → run; resumable only; subagents excluded; considered ids) + stale-pointer repair at start and on resolve.
- [x] Honest send: sent only with proof (session + message position); undelivered / unconfirmed / no-session with the reason; busy unchanged.
- [x] Honest read: ok | empty-session | no-conversation | no-session — never "ok, 0 messages" for an unreadable conversation.
- [x] Send attempts per conversation: goal view, read_goal_transcript, Subagents "Sends — n of m landed".
- [x] Role v25 + send_task description.
- [x] Tests (.NET 7 + client) and the lab 15/15 on throwaway agents with real turns (A stale pointer → sent + repaired; B no-session; C undelivered; D unconfirmed then busy; E the Subagents list).
- [ ] After deploy: the arch runs its live delivery test on web-flow-autodev#2 (the Operator's agent — not touched here).
