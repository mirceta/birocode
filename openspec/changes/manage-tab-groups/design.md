# Design

## The mapping lives in one pure module

`client/src/manage/manageGroups.js` holds `GROUPS` (id, tab keys, home tab) and the helpers the
shell uses: `groupOf(tabKey)`, `tabsOf(groupId, order)`, `tabForGroup(groupId, last)`,
`rememberTab(last, tabKey)`, `cleanLast(stored)`, `groupBadge(groupId, counts)`. Unit-tested;
the shell (`ManageApp.jsx`) only renders.

**Keys never change.** The group is *derived* from the tab key, so `?tab=`, `manageapp.tab`,
presets (`viewPresets.js`), the per-device order/hidden/weights and the `OPEN_TAB_EVENT` from
other surfaces all keep working with no migration. A conversation key (`arch:<id>`, kept only as
a migration) is an Agents tab.

## The strip

Tabs layout: `.mg__head--grouped` wraps; row one is the brand, the four group buttons
(`data-group`, `data-group-badge`) and the layout switch; row two is `tabsOf(group, order)` —
the same `data-tab` buttons as before, so every e2e that clicks `[data-tab=…]` still finds them
once its group is open (the two that do click are `visualizations` and `status`, both reached by
`?tab=` first). Clicking a group calls `setTab(tabForGroup(id, groupLast))`; `setTab` records
`groupLast[group] = tab` under `manageapp.groupLast`.

Panes layout: the same group row; the open group is the Operator's pick, kept under
`manageapp.paneGroup` (it cannot be derived — several panes of several groups are on screen at
once). The second row holds that group's toggles (`tabsOf(group, order)`, so a drag reorders
within the group too); hiding or showing a pane works as before, and a group button carries
`data-group-showing`, the number of its panes on screen, so the Operator can tell where the open
panes are without opening each group.

## Badges

The Agents badge needs the open-request count outside the Requests tab: the shell polls
`GET /api/arch/requests/open` every 15 s (the cheap route, no fleet refresh; the same one the
approve card uses) and adds `activeSubagentCount`. The Watch badge is the existing
`recurringAttention` poll. Nothing new on the server.

## The rename

Label only: i18n `manage.requests` / `rq.title` in en and tr. Written mentions follow in C#
comments and the one agent-facing text that names the tab (`request_arch`'s description and the
approval envelope), `docs/agents.md`, the Understanding app (goal, built, scenarios, cases.json
captions, a2a), the send-as-written change's spec and tasks, and the two evidence scripts.
Archived changes keep their historical wording.
