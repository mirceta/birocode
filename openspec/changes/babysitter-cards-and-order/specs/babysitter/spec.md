## ADDED Requirements

### Requirement: The Babysitter tab lists the most recently active agents first
The Babysitter tab SHALL order its rows by time asleep, shortest first: agents that are
working first, then asleep agents from the most recent stop to the oldest, then rows with no
asleep time (idle, unknown).

#### Scenario: Two stopped agents
- **WHEN** one agent stopped two minutes ago and another three days ago
- **THEN** the agent that stopped two minutes ago is listed above the other, whatever their states

### Requirement: The Babysitter tab shows each agent's open Kanban cards
Each row SHALL list the Kanban cards the agent is an assignee of that are not in the Done
column, each with its reference, title and column. An agent on no open card SHALL show none.
The cards SHALL be the first column of the table, capped in width, and a card's title MAY run
to two lines before it is cut.

#### Scenario: An agent on two cards
- **WHEN** an agent is an assignee of one card in Doing and one in Done
- **THEN** its row lists the Doing card and not the Done card

### Requirement: The Babysitter tab identifies an agent the way the other tabs do
The agent in each row SHALL be a button carrying the same live status dot, the same shared
machine and repo colours and the same mark as the agent's chip on the Kanban and the Status
tab, with the state badge and the machine name on the line below it.

#### Scenario: One agent, three tabs
- **WHEN** the Operator looks at the same agent on the Kanban, the Status tab and the Babysitter tab on one device
- **THEN** it has the same colours and mark in all three, and its dot shows the same live state

### Requirement: The Babysitter tab keeps its rows short
"What is going on" SHALL be shown as one icon with the full sentence on hover and in the opened
row. The last turn and the time asleep SHALL each be one relative duration with the exact date
and time on hover. The loop SHALL be one line with turns used over the limit.

#### Scenario: Reading a time
- **WHEN** the Operator hovers "18 h 20 min ago" in the last-turn cell
- **THEN** the exact date and time of that turn is shown
