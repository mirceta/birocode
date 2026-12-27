# Send as written: a fast lane for requests that name who should do what

## Why

A repo agent that needs another agent to do something calls `request_arch`. The Operator
approves, the arch re-reads the request and usually opens a goal conversation, which writes its
own prompt for the other agent and later retells the result. That path is right, and proven,
for jobs that need a coordinator (the Operator's VM-lab fleet job of 2026-12-24 ran five hours
unattended on it). It is heavy for the other kind of request: "this agent should do exactly
this". On this hub about 17 of 43 requests were of that kind; one request was rewritten five
times because the outcome depended on its wording.

The plan was reviewed in five rounds by fifteen independent critics (understanding-app, tabs
"Critique" and "Final plan"). What survived is small: no new tools, no kinds or rules, no
automatic delivery, nothing removed.

## What Changes

- `request_arch` accepts `tasks: [{to, brief}]` (at most 5; a brief at most 3000 characters).
  Each task is one request row; the rows of one call share a group.
- A third approve action, **Send as written**, the default for a row with `to` and `brief`. The
  hub delivers the brief to that agent word for word, through the existing send path and all
  its checks, with no arch turn and no goal conversation, inside a fixed envelope that says
  who it is from, that the Operator approved it, and what it does not authorise.
- A **delivery state** beside the (still final) decision: waiting, delivered, needs
  re-confirm, failed (with the reason), cancelled. A busy target no longer means "refused":
  the brief waits and the hub retries on its tick. A changed branch, a target the Operator is
  working in, or 12 hours, ask for one click to **deliver now**.
- The row, the Requests tab and `my_requests` show that state.

## Also in this change (added after the first slice)
- At most once per confirmation: an attempt id on the send, remembered by the harness that starts the turn.
- A brief is not an arch answer: no "answered" stamp, no branch assignment.
- The receiving agent's reply is stored on the request, shown, pushed to the asker's machine and passed to the asker as one message.
- The approve card above the asking agent's composer (full chat and embedded dock chat).
- The Babysitter's state word in `my_peers`.

## Known limits
- A peer on an older build ignores the attempt id; after a lost answer the Operator should look at that agent before trying again (the delivery detail says so).
- The answer relay needs the asking agent to be in the arch scope of the deciding harness; otherwise the answer stays on the request and in `my_requests`.
- Not exercised between two real machines yet; the isolated check used the peer route on one harness.

## Impact

Server: `Services/Agents/AgentRequestStore.cs`, `RepoAgentToolbox.Requests.cs`, `RepoAgentToolbox.Peers.cs`,
`RepoAgentMcpServer.cs`, `RepoAgentToolsService.cs`; new `Services/Arch/ArchAgentService.SendAsWritten.cs`
and `BriefLedger.cs`; `ArchAgentService.cs` (send options, turn start), `ArchAgentService.Requests.cs`,
`FleetClient.cs`; `Controllers/ArchController.cs`, `ArchPeerController.cs`; `Services/Autopilot/AutopilotService.cs` (tick).
Client: `client/src/manage/AgentRequests.jsx`; new `client/src/components/chat/RequestApprovals.jsx` in `pages/Chat.jsx`.
Both approve modes that exist today are unchanged.
