# Agent to agent: an audit trail of what happened, and via what way

## Why

The Agent to agent tab showed where each request stands now (To decide) and the messages that
travelled (Message log), but not the history of one request: when it was recorded, who decided,
when the send started, whether it went as a local dock turn or over the fleet to another machine,
when the answer was read and how it got back. The Operator's words (2026-12-27): "I dont like that
there is not like an audit log on the agent-to-agent communication that happened, and via what way
in the agent to agent tab."

## What changes

- **The request store keeps an append-only trail.** Every write of a row also appends one event
  (`recorded`, `approved`, `dismissed`, `confirmed-again`, `sending`, `delivery:<state>`,
  `answered`, `relay:<state>`, `asker-told`, `posted-to-arch`, `pushed`) with who did it when the
  store knows. The events are persisted beside the rows (the last 5000), so the trail survives a restart.
- **A pure builder names the way of every step.** `RequestTrail` turns the events plus the row into
  steps `{at, what, who, via, detail, proof}`: the MCP tool on this machine, the Operator's click
  on a named machine, the approval switch, a builder-lane turn in an agent's dock here (local, no
  network), the fleet route (`POST /api/arch/peer/send` to a machine, with the attempt id), a peer
  transcript read, a decision pushed over the fleet channel, the expiry sweep, the asker taking it
  back. The send audit adds **proof rows**: a turn carrying the brief, the answer or the delivery
  report really started, and over which way. A row older than the trail gets steps derived from
  its timestamps, marked `derived`.
- **Two read-only routes**: `GET /api/arch/requests/audit` (every request's trail, most recently
  changed first) and `GET /api/arch/requests/{id}/trail`. Readable with the gate closed.
- **Shown inside the Message log, not as a third view.** Opening a row shows that request's
  trail as a table (when · what · who · via what way · detail); the log's filter also takes a
  request id; two tiles join the row of tiles — steps over the fleet, briefs sent by the switch.
  (A first cut had a separate Audit view; the Operator asked what it added over the Message log,
  and the honest answer was the trail and the way of each step, not another list — so the trail
  moved into the log's rows and the view went.)
- **The Scenarios tutorial ends every case on the Message log with the row opened** (a new
  place, `audit`), with the trail's lines in the record.

## Out of scope

A trail of arch tasks that are not requests (the Message log keeps showing them); editing or
clearing the trail; a trail pulled from peers (each hub shows what it did itself; the asker's
machine shows the hub's pushed news as such).
