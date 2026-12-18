## ADDED Requirements

### Requirement: A card's leg can be marked the boss

A task card SHALL allow one of its legs (assignees) to be marked the **boss** — a label only,
at most one per card, settable, changeable and clearable. Marking a leg boss SHALL clear the
boss on every other leg of the same card. The boss flag SHALL NOT change dispatch, verification,
the done rule, or the driver/driven leg roles. The Operator SHALL set and clear it on the card
in the dashboard; the arch SHALL set it through a tool; and `list_tasks` SHALL return the boss
state per leg and the card's boss handle.

#### Scenario: At most one boss

- **WHEN** one leg of a card is marked boss and then a different leg is marked boss
- **THEN** only the second leg is the boss and the first is no longer the boss

#### Scenario: Boss is a label only

- **WHEN** a leg is marked boss
- **THEN** its role, its dispatch state, and the card's verification and done rule are unchanged

#### Scenario: Cleared

- **WHEN** the boss leg is cleared
- **THEN** no leg of the card is the boss

### Requirement: A card can be associated with an arch conversation and a goal

A task card SHALL carry an optional associated **arch conversation id** and an optional
associated **goal id** — navigation links only, nothing reads them to drive work. The Operator
SHALL set, change and clear both on the card; the arch SHALL set them through a tool; and when a
goal conversation is started with the card among its tasks, the card SHALL be associated with
that goal automatically **unless** it already has an association (an automatic link SHALL NEVER
overwrite a human's choice). `list_tasks` SHALL return the two ids. The card SHALL render each
association as a chip showing the conversation's name and state that opens that conversation in
the Management dashboard on double-click (the goal in the Subagents tab, the arch conversation in
the Arch tab); an ended or archived goal SHALL still open (read-only). A card with no association
SHALL show no broken link.

#### Scenario: Auto-association does not overwrite a human's choice

- **WHEN** a card already has an associated goal and a new goal conversation is started naming that card
- **THEN** the card keeps its existing association

#### Scenario: Open from the card

- **WHEN** the Operator double-clicks a card's associated goal chip
- **THEN** that goal conversation opens in the Management dashboard, read-only if it has ended or been archived

#### Scenario: Clear

- **WHEN** the Operator clears a card's association
- **THEN** the card shows the pickers again and no chip
