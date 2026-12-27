# Agent to agent: a Preflight view — are the tunnels open, and a ping to prove it

## Why

Before a brief goes to an agent on another computer the Operator had no way to see whether it
could arrive: the Fleet tab shows reachability, the Arch tab the scope and the opt-in switches, the
peer's own gate is on the peer. A failed send was the only test. The Operator's words
(2026-12-27): "should we build like a tab for preflights in agent-to-agent tab where you could see
if all of the communication tunnels are open - like can everyone communicate with everyone".
Agents never talk to each other directly — every message goes through a hub — so "everyone with
everyone" is this hub against every peer, in both directions, not an N × N matrix.

## What changes

- **A pure verdict.** `FleetPreflight` names the checks in the order a brief meets them —
  `answers`, `credential`, `protocol`, `build`, `acceptsSends`, `sendsAllowed`, `gateOpen`,
  `scope`, `pull`, `push` — and gives a machine one of three verdicts: **open** (every check passed),
  **partly** (reachable and trusted, only a switch stands in the way), **blocked** (the tunnel
  itself is shut: no answer, credential rejected, wrong protocol, pull or push failed).
- **The probes go the way a brief goes.** The hub's fleet client describes the peer (answers,
  credential, protocol, build, its opt-in, its gate), pulls its requests (`GET /api/arch/peer/requests`)
  and pushes a **dry-run decision** with a request id no harness has: "no request" back is the proof
  that route, credential and opt-in work, with nothing changed on the peer. The hub's own row checks
  its gate, its opt-in and that something is in scope.
- **A ping is a real round trip.** `POST /api/arch/requests/preflight/ping {sourceId, repoId}` sends
  one one-line task to an agent (local or on a peer) through `SendTask`, the same path a brief
  takes, and `GET …/ping/{nonce}` reads the agent's reply from its transcript and reports the
  round-trip time and the way (a local dock turn, or the fleet route with the transcript read).
- **Routes.** `GET /api/arch/requests/preflight?refresh=` (readable with the gate closed; `refresh`
  dials every peer now, otherwise the cached describe is read and only pull and push go out),
  the ping POST (gated: it starts a turn) and the ping GET.
- **A third view on the Agent to agent tab**: Preflight — tiles (this hub would send, peers,
  open / partly / blocked), the machine × checks table with ✓ ✗ – and a verdict pill, "Check
  again", a Ping select and button per machine, the pings list with state, round trip, way and
  reply. Advanced mode, like the rest of the tab.
- **Proof.** Two isolated twins of this build on one computer — a hub and a peer, each its own
  process, port, data dir and credential — run `e2e-preflight.mjs`: the peer opts in, the hub
  registers it (plus a dead address and a wrong credential), scopes its claude-web-workspace, runs
  the preflight and pings that agent for real. The run is case `preflight` in the Scenarios tab.

## Out of scope

Agent-to-agent between two different computers (the real fleet) comes after this, on a real peer;
removing the stale peers from the fleet is the Operator's action in the Fleet tab.
