## ADDED Requirements

### Requirement: Agents that look after a recurring task are marked as a warning
The Babysitter tab SHALL mark, in its running agents' section, the row of an agent that is
the assignee of at least one recurring card: the row SHALL have a yellow warning background and SHALL name
those cards in words next to the agent ("⚠ recurring: …"). An agent on no recurring card
SHALL NOT be marked.

#### Scenario: An agent with a recurring card
- **WHEN** an agent is the assignee of the recurring card "Reservations for Booking and Airbnb"
- **THEN** its row in the running section is yellow and reads "⚠ recurring: Reservations for Booking and Airbnb"

#### Scenario: An agent without one
- **WHEN** an agent is on no recurring card
- **THEN** its row has the normal background and no such marker
