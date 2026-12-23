## ADDED Requirements

### Requirement: The Babysitter tab has a History mode
The Babysitter tab SHALL offer a switch between Active and History. In History the running
agents' table SHALL keep the same rows in the same order, and SHALL show, in place of the
current data, a timeline for the chosen window in which the periods the agent was running a
turn are black and the rest is white, a time axis for the window, and the time the agent
worked in it. The window SHALL be selectable from the last 6 hours up to the last 7 days.

#### Scenario: Switching to History
- **WHEN** the Operator presses History
- **THEN** the same agents are listed in the same order, each with a black-and-white timeline of the last 24 hours and its time worked

#### Scenario: Reading one stretch
- **WHEN** the Operator hovers a black part of a timeline
- **THEN** its start, end and length are shown

#### Scenario: Back to Active
- **WHEN** the Operator presses Active
- **THEN** the table shows the current data again

### Requirement: History is read from the existing run ledger
The harness SHALL compute an agent's working periods from the run ledger it already keeps
(one start and one finish per run), clipped to the window, and SHALL NOT record anything new
or send anything to an agent for it. A run with no finish SHALL count up to the present only
while that agent is running; otherwise it SHALL be left out. The hub SHALL read each fleet
machine's own agents once per request; a machine that cannot answer SHALL be reported as such
and its rows SHALL say there is no history.

#### Scenario: A run cut by a restart
- **WHEN** the ledger holds a start with no finish for an agent that is not running now
- **THEN** that run is not drawn

#### Scenario: A machine on an older build
- **WHEN** a fleet machine's harness has no history route
- **THEN** its agents' rows read "no history: this machine's harness is too old" and the other rows are unaffected
