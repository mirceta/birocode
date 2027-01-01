## ADDED Requirements

### Requirement: Goal conversations at work are listed in the Babysitter tab
The Babysitter tab SHALL list, above the agent rows, every non-archived goal conversation of this harness's arch that is running a turn, polling its agents, or held on the Operator or a blocked step. A finished goal SHALL NOT be listed.

#### Scenario: A goal is running
- **WHEN** a goal conversation is armed and polling
- **THEN** it is shown as a row above the agent rows with its state, active step and turns used

#### Scenario: The goal ends
- **WHEN** the goal conversation is done or stopped
- **THEN** its row is gone at the next refresh

### Requirement: A goal conversation opens from its Babysitter button
Each listed goal conversation SHALL have a button, and a double-click on it SHALL open that goal conversation in the dashboard's Subagents tab with it selected.

#### Scenario: Double-click
- **WHEN** the Operator double-clicks the button of a listed goal conversation
- **THEN** the Subagents tab opens with that conversation selected
