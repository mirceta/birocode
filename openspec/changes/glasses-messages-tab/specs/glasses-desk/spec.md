## ADDED Requirements

### Requirement: Every message is kept on the phone
Glasses Desk SHALL keep every message written or spoken into its message bar in a file on the phone, from the moment a spoken one is heard and before any send, together with the target it was aimed at and the outcome. The Messages tab SHALL list them newest first and SHALL let each be sent again to its own target, sent to the target picked now, or copied.

#### Scenario: The harness is not reached
- **WHEN** a message is sent while the harness cannot be reached
- **THEN** the entry says it was not sent and why, and the text stays on the phone

#### Scenario: Sent to the wrong place
- **WHEN** the Operator opens the Messages tab after a message went to the wrong target
- **THEN** the entry names where it went, and it can be sent to the target picked now
