# Design — honest-delivery

```
send_task(agent) ─► LiveSessionOf(repo)
                     dock main tab ─► main pointer ─► running session      (only if SessionOwnership.BelongsTo; never a subagent's)
                     pointer unusable + a live one found → MainConversationStore.RepairIfUnusable (logged)
                     none usable but some recorded → no-session (considered ids), nothing started
                   ─► claim the run slot (busy: unchanged)
                   ─► run the turn on that session (errors captured from the stream)
                   ─► AwaitDelivery: poll the transcript for the text (needle = first 60 normalised chars)
                        found            → sent { sessionId, messageIndex }   + the wake promise
                        run ended first  → undelivered (the CLI's error)
                        timeout          → unconfirmed
                   ─► ArchMcpServer records the attempt on the calling conversation
```

- **The dock wins over a usable pointer** that the dock does not show. The Operator's requirement is that a message
  lands where they and the agent's next turn will see it. The pointer itself is left alone (only "make main" moves
  a usable pointer).
- **The peer-API send waits at most 6 s**, because the hub's fleet call times out at 8 s. A slow CLI start then reads
  `unconfirmed` honestly, rather than `sent`.
