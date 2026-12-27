## ADDED Requirements

### Requirement: The Operator can preflight the tunnels to every machine, and ping an agent to prove one
The hub SHALL offer a Preflight view on the Agent to agent tab with one row per machine of the
fleet (itself included): the checks a brief meets along its way — the peer answers, the stored
credential is accepted, the peer speaks this protocol, the builds match, the peer accepts fleet
sends, this hub's Operator allowed sends to it, the peer's gate is open, at least one of its agents
is in this hub's scope, this hub can pull its requests, this hub can push a decision back (a dry
run with an id no harness has) — each marked passed, failed or not applicable with its detail and
time, and a verdict: open (every check passed), partly (reachable and trusted, a switch in the
way), blocked (the tunnel itself is shut). The view SHALL be readable at
`GET /api/arch/requests/preflight` with the gate closed; `refresh=true` SHALL dial every peer now.
The Operator SHALL be able to ping an in-scope agent of any machine: the hub sends one one-line
task through the same path a brief takes and reports when the reply came back, the round-trip
time and the way (a local dock turn, or the fleet route with the reply read from the peer's
transcript). The ping SHALL be gated, since it starts a turn.

#### Scenario: A registered peer that opted in is open
- **WHEN** a second hub accepts fleet sends and this hub registers it with the right credential, allows sends to it and scopes one of its agents
- **THEN** its row reads open with every check passed, pull and push included

#### Scenario: Nothing listens at the address
- **WHEN** a registered address refuses the connection
- **THEN** its row reads blocked at "answers" and the later checks are not applicable

#### Scenario: The credential is wrong
- **WHEN** the peer answers but rejects the stored credential (HTTP 401)
- **THEN** its row reads blocked at "credential"

#### Scenario: A ping comes back over the fleet route
- **WHEN** the Operator clicks Ping on an open peer's row for one of its agents
- **THEN** the ping is listed as sent over the fleet route and, when the agent's reply holds the nonce, as replied with the round-trip time and the way
