## ADDED Requirements

### Requirement: Two-tier tab navigation
The Management App SHALL show, in both layouts, four group buttons — **Agents** (Arch,
Subagents, Agent to agent), **Work** (Tasks, Ideas, Elaborate ideas, Task graph, Kanban),
**Watch** (Babysitter, Events, Status, Fleet topology, Visualizations), **Environment** (Prompts,
Arch examples, Memory, File System, Settings) — and, below them, only the tabs of the open group.
Tab keys and `?tab=` links SHALL be unchanged; the open group SHALL be derived from the active
tab. Each group SHALL remember, per device, the tab last open in it and return to it when the
group is clicked; a group never opened SHALL land on its home tab (Arch, Kanban, Babysitter,
Settings). The Agents button SHALL carry the count of requests waiting for the Operator plus
active goal conversations; the Watch button SHALL carry the count of recurring cards that need
the Operator's eyes. In the panes layout the group is the Operator's own pick (kept per device), the
second row holds that group's pane toggles, every pane already on screen stays on screen whichever group
is picked, and each group button shows how many of its panes are showing.

#### Scenario: Deep link opens the right group
- **WHEN** the app is opened with `?tab=requests`
- **THEN** the Agents group is active, its three tabs are the only tabs shown, and "Agent to agent" is selected

#### Scenario: A group remembers its tab
- **WHEN** the Operator opens Work, picks Task graph, switches to Agents and clicks Work again
- **THEN** Task graph is the selected tab

#### Scenario: Panes keep their arrangement under the group row
- **WHEN** the layout is panes with Kanban and Status on screen and the Operator picks the Watch group
- **THEN** both panes stay on screen, the second row shows the five Watch toggles in the Operator's order, and the Watch button reads 1 showing

### Requirement: The requests tab is called "Agent to agent"
The tab with key `requests` SHALL be labelled "Agent to agent" (Turkish "Ajandan ajana") and its
page title "Agent to agent — <hub>"; the key, its route and its presets SHALL be unchanged.

#### Scenario: Old links still work
- **WHEN** a saved preset or a link names the tab `requests`
- **THEN** the Agent to agent tab opens
