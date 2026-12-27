# Management dashboard: two-tier tabs, and "Agent to agent"

## Why

The Management dashboard grew to eighteen toolbar tabs in one row. The Operator's words
(2026-12-27): "there are so so many things in the tabs now … order that into a 2 tier hierarchy
of tabs and subtabs just so we have less items looking at the same time." The same day they
named the groups and asked that "Repo Agent Requests" be renamed: "it was a bad name".

## What changes

- **Four groups on top, that group's tabs below** (tabs layout): **Agents** (Arch, Subagents,
  Agent to agent), **Work** (Tasks, Ideas, Elaborate ideas, Task graph, Kanban), **Watch**
  (Babysitter, Events, Status, Fleet topology, Visualizations), **Environment** (Prompts, Arch
  examples, Memory, File System, Settings). At any moment: four group buttons and three to five tabs or toggles.
- **Each group remembers the tab last open in it** (per device); a first visit lands on the
  group's home tab (Arch, Kanban, Babysitter, Settings).
- **Badges on the group button**: Agents counts what waits for you (open requests + active goal
  conversations); Watch counts the recurring cards needing eyes. The Agent to agent tab's own
  label carries the open-request count, like Subagents does.
- **Rename**: the tab `requests` is labelled **Agent to agent** (tr: *Ajandan ajana*); the key,
  the `?tab=requests` links, presets and pane arrangements are untouched. Every written mention
  of the old name in code comments, docs, the Understanding app and the MCP tool text follows.
- **Panes layout gets the same two tiers**: the group row on top, that group's pane toggles below;
  the panes on screen are not filtered by the group, and each group button says how many of its
  panes are showing. (The first cut left panes as they were; the Operator did not see the
  hierarchy on their device, which is in panes mode.)

## Out of scope

Moving a tab between groups is a one-line change in `manageGroups.js`; no per-device group
editing. The dashboard-overlay Management view (openspec management-dashboard) embeds this app
and inherits the change without work of its own.
