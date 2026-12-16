## ADDED Requirements

### Requirement: The arch can point a visualization's agent button at a local app

The role prompt's Visualizations section and the `write_visualization` tool description SHALL
teach `<repo-agent handle="MACHINE/repo" app="<id or name>">`: the button opens the agent on that
local app, as the Recurring tab's "Open harness" does; the app comes from `list_agents`' apps for
that agent (a tracking card's `appId`). `list_visualizations`, `read_visualization` and
`write_visualization` SHALL report `embeds.apps`. The role version marker SHALL change so a
running arch picks the guidance up.

#### Scenario: Prompt and catalogue teach the attribute

- **WHEN** the role prompt and `tools/list` are read
- **THEN** both show an `app="…"` example on `<repo-agent>` and name `vizEmbed.openAgent(handle, app)`

#### Scenario: Counts

- **WHEN** the arch writes a visualization whose content has two agent buttons, one with `app`
- **THEN** the tool result reports `embeds: { agents: 2, cards: 0, apps: 1 }`
