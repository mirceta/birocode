## ADDED Requirements

### Requirement: The agent view's header has a run-time switchable layout
The agent view SHALL offer six header layouts — `classic`, `columns`, `toolbar`, `collapsible`,
`rail`, `merged` — selectable from a picker placed in the header's first row, remembered per
browser in `localStorage.claudeweb_dock_header_layout`, applied to every open agent view at
once, with `columns` as the default when no value or an unknown value is stored and `classic`
(today's header, unchanged) selectable. Every layout SHALL render each header section that is present in Classic
(lane switcher, local-app tiles, discover, understanding / goal, engine, git), either visible or
behind at most one click, and SHALL keep every control's behaviour unchanged.

#### Scenario: The Operator picks a layout
- **WHEN** the Operator opens the ⊞ picker and chooses "Merged"
- **THEN** every open agent view re-renders with the merged header, the choice survives a reload of that browser, and other browsers are unaffected

#### Scenario: No stored choice
- **WHEN** a browser has no stored header layout (or an unknown value)
- **THEN** the header renders as Columns

#### Scenario: Classic on request
- **WHEN** the Operator picks Classic
- **THEN** the header renders exactly as before this change, three top rows included, and the choice is stored

#### Scenario: Every section reachable in one click
- **WHEN** a compact layout places a section behind a popover or menu (git chip, ⋯, Local apps ▾, 🧠 ▾, Expand, a rail icon)
- **THEN** one click (or Enter on the focused button) opens it with the section's original controls inside, and Escape closes it

### Requirement: Compact layouts fold the bar, loop and briefing rows into one row
Every layout other than `classic` SHALL render the agent view's bar, the autopilot loop control
and the briefing rules control in one row of the bar's height, keeping each control's behaviour
(maximize on the bar, loop pill + Drive box, briefing pill) and letting the loop / briefing
popovers and status lines open as a dropdown over the header rather than pushing it down.
`classic` SHALL keep the three rows as they are.

#### Scenario: Loop popover from the folded row
- **WHEN** the merged layout is active and the Operator clicks (or focuses and presses Enter on) the loop pill
- **THEN** the loop popover opens below the bar row over the header, the row stays its height, and clicking the pill again closes it

### Requirement: Compact layouts fit at 1366×768 and in narrow windows
Each layout SHALL show no horizontal overflow and no overlapping controls at 1366×768 and at
1920×1080, and SHALL degrade gracefully narrower (columns fold to one column under 640 px of
view width; the toolbar moves its tail into a ⋯ menu under 1100 px).

#### Scenario: Narrow window
- **WHEN** the agent view is narrower than 1100 px with the toolbar layout
- **THEN** discover, understanding and engine are inside the ⋯ menu and the row does not wrap or overflow

### Requirement: Maximized chat hides every header layout
The chat maximize toggle SHALL hide the header in every layout, including the side rail.

#### Scenario: Maximize with the rail layout
- **WHEN** the Operator maximizes the chat while the rail layout is active
- **THEN** neither the header rows nor the rail are shown and the chat fills the dock
