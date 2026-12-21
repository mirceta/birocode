## ADDED Requirements

### Requirement: The End User can switch the web UI between light and dark
The header SHALL offer a one-tap toggle between a light and a dark theme. The choice SHALL be
device-local, persist across reloads, and default to the device's OS colour-scheme preference when
nothing is stored. Switching SHALL recolour every surface that uses the design tokens at once,
without a reload.

#### Scenario: First visit on a dark-mode phone
- **WHEN** a device whose OS prefers dark opens the web UI with no stored theme
- **THEN** the UI renders in the dark theme

#### Scenario: Toggle and reload
- **WHEN** the End User taps the theme toggle in the light theme and then reloads the page
- **THEN** the UI is in the dark theme both before and after the reload

#### Scenario: Agent-coloured dock
- **WHEN** the dark theme is on and a dock is tinted with its agent colour
- **THEN** the dock's background stays dark, tinted toward the agent colour
