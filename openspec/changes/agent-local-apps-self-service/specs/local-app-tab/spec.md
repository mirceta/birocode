## ADDED Requirements

### Requirement: The Local tab and the dock show who registered a local app
Every local-app row in the repository registry SHALL carry `updatedBy` (`operator` for the Local
tab's form, `agent:<handle>` for a repo agent's tool call; null on rows written before this) and
`updatedAt`; `GET /api/repos` SHALL expose both on each `localApps` entry. The Local tab's app
switcher and the dock's app tiles SHALL show a 🤖 badge on an app whose `updatedBy` starts with
`agent:` and SHALL say in the chip's tooltip who set it and how long ago ("set by agent prg ·
5 min ago", "set by the Operator · 2 d ago"); harness apps and legacy rows keep the plain
":port" tooltip. The dashboard SHALL re-read the repo list when an agent's turn ends (`done`), so
an app the agent registered is on the tiles and the Local tab with no step from the Operator.

#### Scenario: An agent's registration is visibly the agent's
- **WHEN** the prg agent registers "Admin console" and its turn ends
- **THEN** the dock tile and the Local-tab chip for Admin console appear without a reload, wear the 🤖 badge, and their tooltip reads ":5300 · set by agent prg · just now"

#### Scenario: The Operator's own registration is unchanged in look
- **WHEN** the Operator adds an app through the Local tab's form
- **THEN** the row is stamped `operator`, no badge is shown, and the tooltip reads ":<port> · set by the Operator · just now"
