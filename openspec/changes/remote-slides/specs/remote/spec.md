## ADDED Requirements

### Requirement: The phone remote is three slides swiped sideways
The phone remote SHALL present its content as three full-width slides — Agents, Dashboards, Controls — that the user
changes by swiping sideways or by tapping the slide's name in a tab strip, and the tab strip SHALL mark the slide in view.

#### Scenario: Swiping changes the slide
- **WHEN** the user swipes the remote one slide to the left from Agents
- **THEN** the Dashboards slide is in view and the tab strip marks Dashboards

#### Scenario: Picking an agent leads to its controls
- **WHEN** the user taps an agent on the Agents slide
- **THEN** the big screen is told to open that agent and the remote shows the Controls slide with that agent's composer

### Requirement: The remote opens the dashboard under a saved preset
The Dashboards slide SHALL list the hub's saved view presets by name, and tapping one SHALL make the big screen show the
Management App arranged as that preset.

#### Scenario: A preset is tapped while the big screen shows the studio
- **WHEN** the user taps a preset and the big screen is on a studio page
- **THEN** the big screen opens the Management App and applies that preset once its presets have loaded

#### Scenario: A preset is tapped while the big screen shows the dashboard
- **WHEN** the user taps a preset and the big screen already shows the Management App
- **THEN** the preset is applied in place, without a page load
