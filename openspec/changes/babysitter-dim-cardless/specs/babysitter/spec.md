## ADDED Requirements

### Requirement: Agents on an open Kanban card stand out in the Babysitter tab
The Babysitter tab SHALL show the row of an agent that is on no open Kanban card washed out,
and SHALL show the row of an agent on at least one open card at full contrast. A washed-out
row SHALL return to full contrast while it is hovered or opened.

#### Scenario: Two agents
- **WHEN** one agent is an assignee of an open card and another is on none
- **THEN** the first row is shown at full contrast and the second is visibly faded

#### Scenario: Reading a faded row
- **WHEN** the Operator hovers or opens a faded row
- **THEN** it is shown at full contrast
