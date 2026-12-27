## 1. Two-tier strip

- [x] 1.1 `manageGroups.js` + unit test (coverage of all 18 keys, group lookup, order, last-tab memory, badges).
- [x] 1.2 `ManageApp.jsx`: group row in both layouts (panes: the Operator's pick under `manageapp.paneGroup`, that group's toggles, a showing count per group), that group's tabs below, per-group last tab under `manageapp.groupLast`, badges; `/arch/requests/open` poll; Agent to agent label carries the open count.
- [x] 1.3 CSS: wrapped header, pill group buttons, badge.
- [x] 1.4 i18n en + tr: group names, hints, `manage.groups`.

## 2. The rename

- [x] 2.1 `manage.requests`, `rq.title` → "Agent to agent" / "Ajandan ajana".
- [x] 2.2 Written mentions: C# comments and the two agent-facing texts, docs/agents.md, Understanding app, send-as-written spec + tasks, evidence scripts.

## 3. Checks

- [x] 3.1 `npm test`, Management bundle rebuilt (served from `events-app/manage/`, so live shows it at once on this checkout), `dotnet build`.
- [x] 3.2 Browser check on an isolated twin: `?tab=requests` opens Agents with "Agent to agent" selected and three tabs; Work → Kanban, then Graph, then Agents and back to Work returns Graph; `?tab=settings` opens Environment; panes layout: the group row too, only the picked group's toggles, switching group keeps every pane, a toggle moves the group's showing count by one, the pick survives a reload; screenshots kept under `screens/`.
