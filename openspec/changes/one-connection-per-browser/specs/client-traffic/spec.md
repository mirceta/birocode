## ADDED Requirements

### Requirement: Live updates use one connection per browser
The web UI SHALL carry the live events of every running conversation shown in any harness tab
of one browser over a single connection to the harness, shared by those tabs. Opening another
harness tab SHALL NOT open another event stream. Closing any tab SHALL NOT interrupt the live
updates of the others.

#### Scenario: Eight tabs
- **WHEN** eight harness tabs are open in one browser and several agents are mid-turn
- **THEN** the browser holds one event-stream connection to the harness

#### Scenario: A tab closes
- **WHEN** one of those tabs is closed
- **THEN** the other tabs keep receiving their agents' events without reconnecting

### Requirement: Background polls are shared across tabs
A recurring background request of the web UI SHALL be made once per interval per browser,
however many tabs ask for it, and SHALL pause while no tab that asks for it is visible.

#### Scenario: The same poll in five tabs
- **WHEN** five tabs each show a view that polls the same path every 5 seconds
- **THEN** the harness receives that request once every 5 seconds from that browser

### Requirement: Sending a prompt does not hold a connection
The web UI SHALL NOT keep a request open for the length of an agent's turn in order to send it
a prompt; the turn's events SHALL arrive over the shared event stream.

#### Scenario: Six agents started from six tabs
- **WHEN** six agents are mid-turn, each started from its own tab
- **THEN** none of those tabs holds a pending send request

### Requirement: Interactive requests always find a free connection
The shared background traffic of one browser SHALL use at most two connections to the harness
at a time, so that a click, a save or a panel load is not queued behind it.

#### Scenario: A save with many tabs open
- **WHEN** the Operator saves a setting with eight harness tabs open and agents mid-turn
- **THEN** the save request is sent at once and completes promptly

### Requirement: The shared connection fails open
A tab SHALL fall back to its own stream and polls when the shared mechanism is unavailable or
fails, and SHALL NOT be left without live updates silently.

#### Scenario: No shared worker
- **WHEN** the browser does not support the shared mechanism
- **THEN** the tab behaves as it did before this change
