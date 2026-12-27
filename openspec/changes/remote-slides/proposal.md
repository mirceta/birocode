# Remote slides: the phone remote as three swipeable slides, with the dashboard presets

## Why
The phone remote (`/remote`, sofa mode) is one long page: reaching the controls means scrolling past every agent, and its
top row only opens four default Management views. The Operator drives the harness from the phone while a big screen (a
projector, or XREAL glasses) only shows it, and asked for sideways slides and for the saved dashboard presets
(Visualizations, Goal conversation cockpit, ...) instead of the default views.

## What Changes
- `/remote` becomes three slides swiped sideways (scroll-snap), with a tab strip that names them: **Agents**,
  **Dashboards**, **Controls**. The scroll / zoom bar stays fixed below all three.
- **Dashboards** lists the hub's saved view presets (`GET /api/settings/view-presets`); tapping one opens the Management
  App on the big screen under that preset. The four default views stay below as "Other views".
- **Controls** holds what was the target card (write to, lanes, Sofa view, Apps, question buttons, Send / Stop, last
  reply). Tapping an agent, or the arch, moves to it.
- `open-view` may carry `preset: <id>`: the big screen applies it in place when it already shows the Management App,
  otherwise it hops there with `?preset=<id>` and the presets bar applies it once loaded. No server change: the command
  vocabulary is unchanged.

## Impact
- Client only: `client/src/pages/Remote.jsx`, `remote.css`, `components/remote/remoteDispatch.js`,
  `manage/PresetsBar.jsx`, `i18n/en.json`, `i18n/tr.json`. Both bundles must be rebuilt (studio and Management).
