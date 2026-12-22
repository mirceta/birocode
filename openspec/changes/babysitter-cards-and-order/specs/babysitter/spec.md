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
