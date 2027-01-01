## ADDED Requirements

### Requirement: The Phone tab works without the glasses
Glasses Desk SHALL have a Phone tab with the sub-tabs Babysitter, Chat and Claude. The Babysitter sub-tab SHALL list the agents at work or with work on the board; a tap on an agent's row SHALL open that agent's chat in the Chat sub-tab, on whichever machine of the fleet the agent is.

#### Scenario: An agent on another machine
- **WHEN** the Operator taps the row of an agent on another machine
- **THEN** the Chat sub-tab shows that agent's latest messages and a box to write to it

#### Scenario: Nothing picked yet
- **WHEN** the Chat sub-tab is opened before any row was tapped
- **THEN** it says to pick an agent on the Babysitter sub-tab
