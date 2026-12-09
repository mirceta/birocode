## ADDED Requirements

### Requirement: A goal conversation's busy banner never hides the composer
The busy banner of a goal conversation SHALL be a single line in the normal flow above the composer: the goal id, the goal text truncated to one line, turns and poll, and the number of queued Operator messages. The full goal text SHALL be available behind a toggle, in a panel of bounded height. The composer SHALL stay visible and usable at any goal-text length and any viewport width, in the Subagents goal chat, the Management Arch tab and the studio Arch tab. While the goal runs, a message typed there SHALL be queued for the goal and counted on the banner; while the goal is held on the Operator, it SHALL be sent at once.

#### Scenario: A several-paragraph goal is running
- **WHEN** the Operator opens the Chat of a running goal whose text is 1578 characters long
- **THEN** the banner is one line, the composer is fully visible, and a typed message is queued with "queued (1)" shown on the banner

#### Scenario: A phone-width pane
- **WHEN** the same conversation is opened at phone width
- **THEN** the composer is reachable and not covered by the banner
