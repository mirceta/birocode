## ADDED Requirements

### Requirement: Goal conversations are listed among the agents in the Babysitter tab
The Babysitter tab SHALL list every non-archived goal conversation of this harness's arch as a row in the same list and the same order as the agent rows: a goal at work (running a turn, polling, or held) stands first with the working agents; a finished goal stands where an agent that stopped at that moment would stand. A goal that ended more than a day ago SHALL be hidden together with the idle agents and shown with them.

#### Scenario: A goal is running
- **WHEN** a goal conversation is armed and polling
- **THEN** its row is at the top of the list with its state, active step and turns used

#### Scenario: The goal ends
- **WHEN** the goal conversation finished 15 minutes ago
- **THEN** its row stays, between the agents that stopped before and after it, with the time since it ended

### Requirement: A goal conversation opens from its Babysitter button
Each listed goal conversation SHALL have a button, and a double-click on it SHALL open that goal conversation in the dashboard's Subagents tab with it selected.

#### Scenario: Double-click
- **WHEN** the Operator double-clicks the button of a listed goal conversation
- **THEN** the Subagents tab opens with that conversation selected
