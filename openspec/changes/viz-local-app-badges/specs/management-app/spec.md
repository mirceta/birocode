## ADDED Requirements

### Requirement: An agent button in a visualization can name a local app

A visualization page SHALL be able to add `app="<id or name>"` to `<repo-agent handle>`. The
button SHALL then show the app next to the agent's facts, and a **double-click** SHALL open the
agent **on that app** through the shared opener, exactly as "Open harness" does for a tracking
card on the Recurring tab. The app SHALL be matched against the agent's local apps from the fleet
status, by id and then by name, case-insensitively. A button without `app` SHALL behave as before.
The tab's list row and the visualization's API summary SHALL report how many agent buttons name an
app (`embeds.apps`).

#### Scenario: App the agent has

- **WHEN** the page embeds `<repo-agent handle="M/repo" app="admin">` and the fleet lists an app `admin` for that agent
- **THEN** the button shows `▣ <the app's name>` and a double-click opens the agent's harness tab with that app selected (`…&app=admin`)

#### Scenario: App named by its name

- **WHEN** the `app` attribute holds the app's display name in any letter case
- **THEN** the button shows the app's name and the open carries the app's id

#### Scenario: App the agent does not have

- **WHEN** the fleet lists the agent's apps and the named one is not among them
- **THEN** the button shows the app dashed red (`✖ <name>`), a double-click opens the agent without an app, and the dashboard shows its "app not found" notice

#### Scenario: Machine that does not report apps

- **WHEN** the agent's machine runs a build whose fleet status carries no app list
- **THEN** the button shows the app as written and the open carries it as given, for the agent's dock to check

#### Scenario: Unknown agent

- **WHEN** the handle is not on the fleet
- **THEN** the button is the dead `✖ unknown agent` button, shows no app, and does nothing on double-click

#### Scenario: Scripted page

- **WHEN** a page script calls `vizEmbed.openAgent(handle, app)`
- **THEN** the agent opens on that app exactly as a button's double-click does
