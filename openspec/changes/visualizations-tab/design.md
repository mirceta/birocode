# Design — visualizations-tab

## D1. Store: `visualizations.json` in the data dir, seeded once

`VisualizationStore` (`Services/Visualizations/`) follows `ElaborateIdeaStore`: a list of
records `{ Id, Title, Content, CreatedAt, UpdatedAt }`, atomic temp+rename save, an
unreadable file is never overwritten by a re-seed. Content is the raw HTML text (a full
document or a fragment). When the store FILE does not exist yet the store writes the demo
visualization (D7) — so a deleted demo stays deleted, and an existing hub never gets it
re-added. `dirOverride` keeps tests temp-dir backed.

## D2. The page: served from the store, wrapped by the harness

`GET /api/visualizations/{id}/page` answers `text/html; charset=utf-8`, `Cache-Control:
no-store` (the Understanding app's rule: an overwrite shows on the next reload), with
`Content-Security-Policy: default-src 'none'; script-src 'unsafe-inline'; style-src
'unsafe-inline'; img-src data: blob:; font-src data:; frame-ancestors 'self'` and
`X-Frame-Options: SAMEORIGIN`. `VisualizationPage.Compose(content)` injects one
`<script>` (the embed runtime, D4) and one `<style>` (the button look) before `</head>`
when there is one, else at the start of a fragment — the authored markup is otherwise
untouched. No external scripts can load (CSP), so the only code that runs is the author's
inline code plus the harness's runtime.

## D3. Sandbox: `allow-scripts`, never `allow-same-origin`

The tab iframes the page with `sandbox="allow-scripts"`. Without `allow-same-origin` the
page runs in an opaque origin: it has no cookies, cannot read the dashboard's DOM or
storage, and a `fetch('/api/...')` is cross-origin without credentials — refused by the
password gate even before CORS, and forbidden anyway by `connect-src 'none'`. That is the
"cannot reach harness APIs beyond the documented embed" rule, enforced twice.

## D4. The embed protocol (postMessage, three message types)

The runtime (inside the page) and the tab (parent) talk over `postMessage` with target
`'*'` (an opaque origin has no other address); the parent accepts only messages whose
`source` is its own iframe's `contentWindow`, and the runtime only messages whose source
is `window.parent`. Messages:

- page → parent `{ type: 'viz:resolve', handles: [...], cards: [...] }` — sent on load
  (after scanning `<repo-agent handle>` and `<board-card id>`) and whenever the author
  adds elements (a `MutationObserver` re-scans).
- parent → page `{ type: 'viz:state', agents: { [handleLower]: AgentRow | null }, cards: {
  [ref]: CardRow | null } }` — the answer, and again on every fleet poll (5 s) so the dot,
  branch and availability stay live. `null` = unknown → the dead state.
- page → parent `{ type: 'viz:open-agent', handle }` on double-click;
  `{ type: 'viz:open-card', id }` on a chip click. The parent calls
  `openAgentHarness({ sourceId, repoId, label }, fleet)` — the SAME function the Kanban
  legs and Fleet Status chips call — or shows the Kanban tab with the card highlighted.

`AgentRow` = `{ handle, name, machine, sourceId, repoId, branch, availability, running,
runningSince, machineHue, repoHue, glyph, monogram }`; `CardRow` = `{ id, ref, title,
status, column }`. Resolution is the pure module `client/src/manage/vizBridge.js`
(`resolveHandles(fleet, handles)`, `resolveCards(board, refs)`, `agentRowOf`), unit-tested
with node:test. A handle matches case-insensitively on the fleet row's `handle`
(`MACHINE/repo#n`); a bare `repo#n` resolves when exactly one machine has it.

## D5. The button is the Kanban legs' button

The runtime renders `<button class="viz-agent" data-handle data-state>` with the dot
(`viz-dot--running|idle|unknown`, the same three states as `agentDotState`), the agent name,
` · MACHINE`, `⎇ branch`, and the availability word; machine hue as border and repo hue as
tint through the same `--tg-machine-h` / `--tg-repo-h` custom properties the Kanban chips
use (the parent sends the hue it got from the shared palette). Double-click = open. A
`null` row renders `viz-agent--dead` with `✖` and `unknown agent · <handle>` — unmistakable.

## D6. API

```
GET    /api/visualizations            -> { items: [ { id, title, createdAt, updatedAt, size, embeds: { agents, cards } } ] }
POST   /api/visualizations            { title?, content? }  -> { item }
GET    /api/visualizations/{id}       -> { item: { …summary, content } }
PUT    /api/visualizations/{id}       { title?, content? }  -> { item }   (partial)
DELETE /api/visualizations/{id}       -> { deleted }
GET    /api/visualizations/{id}/page  -> text/html (sandboxed page, D2)
```

## D7. Arch tools and the role prompt

`ArchAgentService.Visualizations.cs`: `ToolListVisualizations()`, `ToolReadVisualization(id |
title)`, `ToolWriteVisualization(id?, title, content)` (no id → create; id → update either
field), `ToolDeleteVisualization(id)`. Every call is audited (`AuditTool`). The role prompt
gets a "## Visualizations" section: what the tab is, the two embed tags with a four-line
example, the sandbox rule (inline only, no network), and "draw only when the Operator asks
or the picture is part of your answer". `RoleVersionMarker` bumps to v26 so existing arch
homes re-seed their `CLAUDE.md`.

The seed demo is the Bironext local effort: three machine lanes — `DESKTOP-POAPPP3`
(development: `web-flow-autodev#2`, `prgcopies`, `agent-vm-spawn`), `laptop_pisarna` (idle
second seat: `web-flow-autodev`, `prg`, `agent-vm-spawn`), `fotrsqlbirokrat` (deployment
target: `web-flow-autodev`, `prg`, `agent-vm-spawn`) — SVG arrows labelled
"web-flow-autodev orchestrates prg" and "agent-vm-spawn runs the VM install tests", and
the cards `f743bdac` / `4202fce6` / `8e3ff4e1` as chips. On a hub whose fleet does not list
those handles they render dead — which is exactly the honest state.

## D8. Kanban: one passive listener

`KanbanBoard` adds a `manage:open-card` listener: scroll `[data-task="<id>"]` into view and
flash it for two seconds. Nothing else on the board changes; the Understanding app is not
touched.

## D9. Graph libraries: vendored and inlined, never fetched

The CSP forbids external scripts, so a page cannot load a library from a CDN — and the
convention is "no CDN" anyway. Cytoscape.js (3.34.0, MIT, the same version the Task graph
bundles) is embedded in the assembly (`viz.vendor.cytoscape.min.js`) and
`VisualizationPage.Compose` inlines it as `<script data-viz-lib="cytoscape">` in the head of
any page whose content mentions `cytoscape` (a cheap, predictable opt-in: `UsesCytoscape`),
before the embed runtime and therefore before an author's body script. Graph nodes are
canvas, not DOM, so the runtime grows a page-side helper, `window.vizEmbed`:
`watch(handles)` / `watchCards(refs)` add handles the page has no tag for to the resolve
request, `onState(fn)` fires with `{ agents, cards }` on every answer, `agent(h)` reads one
row, and `openAgent(h)` / `openCard(id)` post the same `viz:open-agent` / `viz:open-card`
the buttons post — so a Cytoscape node coloured by `availability` and wired to `dbltap`
behaves exactly like a `<repo-agent>` button. The list and the arch index report
`libraries: ["cytoscape"]` for such a page. Other libraries follow the same path when
needed (vendor → embed → opt-in → inline); none is fetched.
