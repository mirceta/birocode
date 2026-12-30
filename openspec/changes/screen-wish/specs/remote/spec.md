## ADDED Requirements

### Requirement: The phone states a wish and the hub makes it true
The hub SHALL keep one wish per screen name, replace it when a new one arrives, and repeatedly compare it with what the
screen reports, sending corrective commands to the machine the screen is on until the two match or 20 seconds have passed.

#### Scenario: The screen is on another machine than the phone assumed
- **WHEN** a wish for a home agent arrives while the screen reports in on a peer
- **THEN** the hub sends the screen home through that peer and then opens the agent, without the phone naming where the screen was

#### Scenario: Many wishes in a row
- **WHEN** five wishes arrive within two seconds
- **THEN** only the last one is pursued and no command for the earlier four remains waiting anywhere

### Requirement: The hub reports a verdict
The hub SHALL answer `GET /api/remote/wish` with the wish, what the screen really shows and where, and a verdict of
`showing`, `on its way` or `failed` with a reason in plain words.

#### Scenario: No page is listening
- **WHEN** a wish is set and no page with that name reports in on any reachable machine within 20 seconds
- **THEN** the verdict is `failed` with the reason that nothing is listening
