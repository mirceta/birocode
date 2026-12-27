## ADDED Requirements

### Requirement: The Operator can read the audit trail of every request, with the way of each step
The hub SHALL keep an append-only trail of every change to a request — recorded, approved or
dismissed, confirmed again, sending, each delivery state, answered, each relay state, the asker
told, posted to the arch, pushed to the asker's machine — persisted beside the requests. For every
step the hub SHALL say when, what, who did it and via what way: the `request_arch` tool on this
machine, the Operator's click on a named machine, the approval switch, a builder-lane turn in an
agent's dock on this machine (local), the fleet route to a named machine (`POST /api/arch/peer/send`,
with the attempt id), a peer transcript read, a decision pushed over the fleet channel, the expiry
sweep, or the asker taking it back. Where the send audit records a turn carrying the brief, the
answer or the delivery report, the trail SHALL show it as a proof step with the way the turn went.
The trail SHALL be readable at `GET /api/arch/requests/audit` and `GET /api/arch/requests/{id}/trail`
with the gate closed, and SHALL be shown on the Agent to agent tab inside a Message log row when
the row is opened; the log's filter SHALL also take a request id, and the log's tiles SHALL count the
steps that went over the fleet and the briefs the switch sent. A request older than the trail SHALL get steps derived from its
timestamps, marked as derived.

#### Scenario: A local hand-over leaves a complete trail
- **WHEN** an agent on this machine asks for a brief to another agent on this machine, the Operator clicks Send as written, the receiver answers and the answer is passed back
- **THEN** the trail reads recorded (via request_arch, local) → approved (the Operator's click on this hub) → delivery: waiting → sending → delivered (a builder-lane turn in the receiver's dock, local) → answered (read from its transcript) → answer passed back (a turn in the asker's dock), with proof steps for the brief turn and the answer turn

#### Scenario: A brief to another machine names the fleet route
- **WHEN** the target agent lives on another machine of the fleet
- **THEN** the sending and delivered steps say `POST /api/arch/peer/send` to that machine with the attempt id, the answered step says the peer transcript on that machine, and a row pulled from a peer says it was pulled from that machine

#### Scenario: A switch-approved brief says so
- **WHEN** the approval switch sent a brief without a click
- **THEN** the approved step's way is the approval switch on this hub, no click

#### Scenario: A Message log row opens to its trail
- **WHEN** the Operator opens Agents → Agent to agent → Message log, types a request id into the filter and clicks the brief's row
- **THEN** only that request's rows are listed and the opened row shows the trail as a table: when, what, who, via what way, detail
