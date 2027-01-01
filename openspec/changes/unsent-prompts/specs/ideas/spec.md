## ADDED Requirements

### Requirement: A prompt records what it needs to be run
An idea (an unsent prompt) SHALL carry an optional free-text "needs": what it needs to be run. A caller that does not send the field SHALL leave it unchanged.

#### Scenario: Written with needs
- **WHEN** the Operator keeps a prompt and writes "a prg agent on a machine with SQL Server" as what it needs
- **THEN** the card shows that under Needs, and it is still there after an edit of the prompt's text

### Requirement: A prompt can be handed to any repo agent of the fleet
The Unsent prompts tab SHALL list every repo agent of the fleet for each prompt, SHALL narrow that list to the agents whose name, machine or branch contains every word typed, and SHALL hand the prompt to the picked agent either as a prompt in its conversation or into its stash, as it is or inside a chosen wrapper.

#### Scenario: Narrowed by a word
- **WHEN** the Operator types "prg" in a card's agent filter
- **THEN** only the agents matching "prg" are offered

#### Scenario: The agent is busy
- **WHEN** a prompt is sent to an agent that is running
- **THEN** the card says it is busy and the prompt stays unsent

### Requirement: A handed-over prompt is kept in a history
A prompt that was handed over SHALL keep a record of each hand-over (when, to which agent, sent or stashed, the wrapper) and SHALL be listed in the History instead of among the unsent, from where it can be sent again, put back among the unsent, or deleted.

#### Scenario: Sent
- **WHEN** a prompt was sent to prg @ spacex
- **THEN** it is listed in the History with "sent to prg @ spacex" and the time, and it is no longer among the unsent
