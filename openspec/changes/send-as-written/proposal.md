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

## Not in this change (later slices of the same plan)

The approve card in the asking agent's dock; storing the other agent's reply and passing it
back; the hardened peer contract (request id on the peer send route, at-most-once, a reply
lookup); a Babysitter state word in `my_peers`.

## Known limits of this slice

- The brief is sent with the arch's actor stamp, so on the receiving harness `my_requests`
  may show an unrelated approved request of the receiver as "answered". Fixed by the peer
  contract slice.
- A requester on a peer can only use `tasks` once that peer runs this build.
- The answer still reaches the asker only if the other agent is told to report (the envelope
  says its reply is not relayed yet).

## Impact

`Services/Agents/AgentRequestStore.cs`, `RepoAgentToolbox.Requests.cs`, `RepoAgentMcpServer.cs`;
new `Services/Arch/ArchAgentService.SendAsWritten.cs`; `ArchAgentService.Requests.cs` (pull
parser); `Controllers/ArchController.cs`; `Services/Autopilot/AutopilotService.cs` (tick);
`client/src/manage/AgentRequests.jsx`. Both approve modes that exist today are unchanged.
