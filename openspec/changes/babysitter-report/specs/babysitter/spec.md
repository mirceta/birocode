## ADDED Requirements

### Requirement: The Babysitter reports every repo agent's state by reading only
The harness SHALL run a Babysitter sweep that, for every local repo agent (a registered repo
holding a dock tab or in the arch's scope), reads the loop state, whether a turn is running,
and the last turns of the conversation with their times, and assigns exactly one state:
working, question, error, capped, waiting-send, stuck, finished or idle. The sweep SHALL NOT
send a prompt to any agent, SHALL NOT arm, stop or change a loop, and SHALL NOT make a model call.

#### Scenario: A loop asked for a human
- **WHEN** an agent's goal loop has stopped with status escalate
- **THEN** the report shows the agent as question, with the loop's question and how long it has been asleep

#### Scenario: A turn cut by a restart
- **WHEN** a driven loop is still marked active, no turn is running, and its last activity is 10 or more minutes old
- **THEN** the report shows the agent as stuck

#### Scenario: A plain turn finished
- **WHEN** an agent has no loop, no turn is running, and the last message is the agent's
- **THEN** the report shows the agent as finished, asleep since that message

#### Scenario: A running agent
- **WHEN** a turn is running
- **THEN** the report shows the agent as working and counts no time asleep

### Requirement: The hub reports the whole fleet
The hub's report SHALL contain its own agents and, read once per pass from each fleet
machine, that machine's agents. A machine that cannot be reached SHALL appear as one
"machine dark" row. A machine whose build has no Babysitter SHALL be reported from its
describe: running agents as working, the rest as unknown.

#### Scenario: A peer is off
- **WHEN** a fleet machine does not answer
- **THEN** the report has one row for that machine in state dark, and the rest of the report is unaffected

### Requirement: The sweep runs on a timer the Operator controls
The sweep SHALL run every N minutes (default 5, 1 to 60) while switched on, and on demand.
The switch, the interval and the last report SHALL persist across restarts.

#### Scenario: Switched off
- **WHEN** the Operator switches the Babysitter off
- **THEN** no pass runs until it is switched on or "Run now" is pressed, and nothing else in the harness changes

### Requirement: The report is shown in the Management dashboard and readable by the arch
The Management dashboard SHALL have a Babysitter tab listing every agent with its state, a
short note of what is going on, its loop with turns used, the time of its last turn, and how
long it has been asleep; opening a row SHALL show the last turns and the reasons for the
verdict. The arch SHALL have a read-only tool `read_babysitter` returning the report without
the turn texts. The Babysitter SHALL NOT wake the arch.

#### Scenario: The Operator delegates a row
- **WHEN** the Operator tells an arch conversation to deal with an agent the report shows as stuck
- **THEN** the arch can read that row with `read_babysitter` and act with its existing tools
