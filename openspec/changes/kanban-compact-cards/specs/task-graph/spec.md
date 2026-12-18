## ADDED Requirements

### Requirement: Kanban cards are compact until opened
A Kanban card SHALL by default show only its top part: the title row with its controls, the
assignee chips, and one brief line naming the current progress step and the Board check
status word, plus short markers for legs, an external owner, an agent reading that wants
attention, and being blocked. The Progress steps, Legs, Board check, Owner, Agent and Links
sections SHALL be shown only when the card is opened or when the board's "Expand all cards"
toggle is on. The toggle's state SHALL be kept per browser across reloads. A compact card
whose Board check is "Needs human" SHALL keep an inline Resolve control, and the colored
card edge for needs-human and not-verified cards SHALL stay visible in both views.

#### Scenario: The default view
- **WHEN** the Operator opens the board
- **THEN** every card shows its title, assignees and one brief line, and no Board check or Agent section is rendered

#### Scenario: Opening one card
- **WHEN** the Operator clicks a compact card
- **THEN** that card shows all its sections and its detail editor, and the other cards stay compact

#### Scenario: Expand all
- **WHEN** the Operator presses "Expand all cards" and reloads the page
- **THEN** every card shows all its sections, the toggle reads "Compact cards", and pressing it returns every card to compact

#### Scenario: A card that needs a human
- **WHEN** a compact card's Board check is "Needs human"
- **THEN** the brief line says so and carries a Resolve control that clears the request without opening the card
