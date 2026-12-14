# visualizations-tab — Management "Visualizations" tab: arch-authored pages with live repo-agent buttons

Fleet task 91029ef07b0948f981bdf8814fb26c93 (assigned by the arch, 2026-12-14).

## Why

The Kanban, the Task graph and Fleet Status each show the fleet from ONE fixed angle. When
the Operator wants a picture that fits an effort — "three machines, who orchestrates whom,
which cards belong where" — there is nowhere in the harness to draw it, and nothing drawn
outside the harness can carry the live agent state (busy / free, branch) or open an agent.
The arch can already explain things in prose; it has no surface to draw on that the
Operator sees on the dashboard.

## What Changes

- A new Management tab **Visualizations** (`?tab=visualizations`, Advanced mode): a list
  of visualizations (title, last edited) with create / rename / delete / pick, and the
  picked one rendered in a sandboxed iframe.
- A visualization is a **free-form HTML/SVG/JS page** authored by the arch (or pasted by
  the Operator), **stored on the harness backend** in `visualizations.json` under the data
  dir — the same store family as the dashboard's other data (`elaborate-ideas.json`,
  `recurring.json`), CRUD over `/api/visualizations`. The page is served no-store from the
  store at `GET /api/visualizations/{id}/page`, the way the Understanding app is served from
  its folder.
- **Live repo-agent buttons inside the page**: the author writes
  `<repo-agent handle="MACHINE/repo#n"></repo-agent>`; a tiny JS helper the harness injects
  renders the same button the Kanban legs and Fleet Status show (activity dot, name,
  machine, branch, availability / busy, machine + repo hue). **Double-click opens the
  agent** through the one shared opener (`openAgentHarness`), so a cross-machine handle
  opens that machine's harness exactly as the Kanban does. A handle no fleet machine lists
  renders as a clearly marked **dead button** (`✖ unknown agent`), never silently.
- **Card chips** (optional in the same page): `<board-card id="f743bdac"></board-card>` (a
  card id or `#ref`) renders the card's title and column; click shows the Kanban tab with
  that card highlighted. An unknown id is a dead chip.
- **Arch tools**: `list_visualizations`, `read_visualization`, `write_visualization`
  (title + content; create or update), `delete_visualization`; the role prompt gains a
  section with the embed syntax and an example, so the arch can draw on the Operator's ask.
- **Graphs**: Cytoscape.js is vendored into the harness and inlined into any page that mentions
  `cytoscape`; a page-side helper (`vizEmbed.watch / onState / openAgent`) gives graph nodes the
  same live agent state and double-click open as the buttons.
- **Safety**: the page runs in `sandbox="allow-scripts"` (opaque origin: no cookies, no
  same-origin access to the dashboard or the harness APIs) with a Content-Security-Policy
  that forbids network (`connect-src 'none'`, no external scripts). Its ONLY channel to the
  harness is the documented embed protocol: the parent answers handle / card look-ups and
  open requests, nothing else.
- **Seed**: a demo visualization of the Bironext local effort (three machine lanes, arrows,
  the three cards) is created when the store is first created, so the tab is never empty on
  first open.

## Non-goals

- Editing the HTML in the dashboard beyond a plain textarea (the arch authors; the Operator
  may paste). No WYSIWYG, no versioning.
- Replicating visualizations between harnesses.
- Any change to the Kanban's or the Understanding app's existing behaviour: the Kanban only
  gains a passive "highlight this card" listener; the Understanding app is untouched.
- Basic mode (Advanced, per the UI-modes convention).
