# Design — agent-view-compact-header

## D1 · One pure plan, rendered six ways

`client/src/components/dashboard/headerLayout.js` holds the whole decision table:
`presentSections(flags)` → which of `lanes apps discover understanding provider git` exist right
now (same conditions the JSX used before: no apps → no apps row; a local app on the screen hides
everything but lanes and apps), `planHeader(layout, sections)` → each present section placed
exactly once in that layout's slots. The test asserts this for all six layouts and every subset
of present sections, that the layouts differ, and that an unknown value falls back to Classic.
Rendering cannot drop a section the plan placed: `renderHead()` iterates the plan.

## D2 · The sections keep their JSX

`PinnedAgent.jsx` wraps the original markup of each section in `sectionLanes / Apps / Discover /
Understanding / Provider / Git(opts)` with a `bare` variant (chip styling, no block padding,
capabilities hidden) for the dense layouts. Handlers, data attributes and the elements the other
tests and the autopilot look for are unchanged; the layouts only choose where a section sits and
whether it is visible before a click. Each placed section carries `data-head-section=<name>`, a
container that hides sections behind a click carries `data-head-sections="…"`, so a browser
check can prove presence.

## D3 · Per browser, instantly everywhere

The picker writes `localStorage.claudeweb_dock_header_layout` and dispatches a
`claudeweb:header-layout` window event; every mounted agent view listens and re-plans. Classic
removes the key. Nothing is sent to the server, nothing is per repo, so the Management App and
other devices are unaffected (openspec `ui-modes` style: device-local).

## D4 · One popover for every "one extra click"

`HeadPopover.jsx`: a button (`aria-haspopup="true"`, `aria-expanded`, `aria-controls`) and a
panel below or to the right; Escape and an outside pointerdown close it; focus stays on the
button. Used for the git chip (the full git block inside), the ⋯ overflow of the toolbar, the
Local apps ▾ and 🧠 ▾ menus of Merged, the 🧠 and ⎇ rail icons, and the picker itself.

## D5 · Width rules without JS where possible

`.phone__head` is a CSS container; Columns collapses to one column under 640 px by a container
query. The toolbar's "inline when wide, ⋯ when narrow" needs to know the view's width, so a
ResizeObserver (`useElementWide(ref, 1100)`) decides it; it defaults to wide before the first
measurement so SSR-less first paint matches the common case.

## D6 · Default Classic, advanced only

The picker ships behind the agent dock, which is already an Advanced-mode surface; Basic mode
never sees it. Classic is literally the old render path, so a browser with no key sees no change.

## D7 · The top rows fold by CSS, not by new components

`foldsTopRows(layout)` (true for every layout but Classic) makes `PinnedAgent` render the same
bar `<button>`, `DockLoopControl` and `BriefingRules` inside one `.phone__top` flex row instead
of as three stacked blocks. Neither component changes: `.phone__top` turns the loop / briefing
blocks into inline pills and positions their `.phone__loop-pop` / `.phone__loop-msg` children
absolutely under the row (dropdown over the header, 560 px wide, right-aligned). The bar keeps
its maximize click, its truncating name / path and its star / wide / waiting toggles. Classic
renders the original sequence untouched, so a browser with no stored layout sees no change.
