## ADDED Requirements

### Requirement: Recurring tasks are a section of the Babysitter tab
The Management dashboard SHALL NOT have a separate Recurring tab. The Babysitter tab SHALL
show, below the running agents, a Recurring tasks section with one row per recurring card:
its title, its agent, its kind (tracking-only or scheduled), what runs or the schedule, when
it runs next and how its last run ended. Opening a row SHALL show the card's editor, its
actions and its run history, and the section SHALL offer creating a scheduled task and a
tracking-only card. A link or saved choice of the old Recurring tab SHALL open the Babysitter tab.

#### Scenario: The old tab is gone
- **WHEN** the Operator opens the dashboard with `?tab=recurring`
- **THEN** the Babysitter tab is shown, with the recurring cards listed in its lower section

#### Scenario: Editing a card
- **WHEN** the Operator clicks a recurring row
- **THEN** the card's editor, actions and run history are shown under that row

### Requirement: The split between running agents and recurring tasks is adjustable
A bar between the two sections SHALL be draggable up and down, and movable with the arrow
keys, to set the height of the running agents' section. The height SHALL be kept per browser
across reloads.

#### Scenario: Dragging the bar
- **WHEN** the Operator drags the bar up by 150 px and reloads the page
- **THEN** the running agents' section is 150 px shorter and stays so after the reload
