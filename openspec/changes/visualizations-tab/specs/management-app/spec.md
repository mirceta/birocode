## ADDED Requirements

### Requirement: Visualizations tab

The Management App SHALL offer a **Visualizations** tab (`?tab=visualizations`, Advanced
mode). It lists the harness's stored visualizations (title, last edited, embed counts)
newest-edited first, lets the Operator create one (title + pasted HTML), rename, delete and
pick one, and renders the picked one in an iframe sandboxed with `allow-scripts` only.

#### Scenario: Pick and render

- **WHEN** the Operator clicks a visualization in the list
- **THEN** its page is loaded from `GET /api/visualizations/{id}/page` into the sandboxed iframe and the list marks it as picked

#### Scenario: Persists across reload

- **WHEN** a visualization is created through the API or the arch tool and the dashboard is reloaded
- **THEN** it is still listed and renders the same content (the store is the harness's `visualizations.json`)

### Requirement: Live repo-agent buttons inside a visualization

A visualization page SHALL be able to embed `<repo-agent handle="MACHINE/repo#n">`; the
harness-injected runtime renders it as the same agent button the Kanban legs and Fleet
Status show (activity dot, name, machine, branch, availability, machine + repo hue), kept
live from the fleet status poll. **Double-click** opens that agent through the shared
opener, on this machine or on a peer machine, exactly as a Kanban leg does.

#### Scenario: Known handle

- **WHEN** the page embeds a handle that a fleet machine lists
- **THEN** the button shows that agent's name, machine, branch and availability, and a double-click opens the agent's harness tab

#### Scenario: Unknown handle

- **WHEN** the page embeds a handle no fleet machine lists
- **THEN** the button renders in a clearly marked dead state (`✖ unknown agent · <handle>`) and does nothing on double-click

### Requirement: Card chips inside a visualization

A visualization page SHALL be able to embed `<board-card id="<id or #ref>">`; it renders the
card's title and column; a click shows the Kanban tab with that card highlighted. An
unknown id renders as a dead chip.

#### Scenario: Known card

- **WHEN** the page embeds a card id the board has
- **THEN** the chip shows the card's title and column and a click opens the Kanban with the card highlighted

### Requirement: Graph libraries are inlined, never fetched

A visualization page that mentions `cytoscape` SHALL receive the harness's vendored Cytoscape.js
inlined before its own script, and the page-side helper `vizEmbed` SHALL let a script ask for
handles (`watch`), read the resolved rows on every fleet update (`onState`), and open an agent or
card (`openAgent`, `openCard`) through the same messages the buttons use.

#### Scenario: A graph node carries live agent state

- **WHEN** a page builds a Cytoscape graph whose nodes carry handles and wires `onState` and `dbltap`
- **THEN** the library is present without any network request, a known handle's node is marked live and an unknown one dead, and a double-tap on a live node opens that agent

### Requirement: An authored page cannot reach the harness beyond the embed

The page SHALL run in an opaque origin (`sandbox="allow-scripts"`, never
`allow-same-origin`) and SHALL be served with a Content-Security-Policy that forbids network
access and external scripts. The parent SHALL act only on the three documented messages
(`viz:resolve`, `viz:open-agent`, `viz:open-card`) and only from its own iframe.

#### Scenario: A page tries to call the API

- **WHEN** inline script in a visualization calls `fetch('/api/repos')`
- **THEN** the request is blocked by the page's CSP and, were it sent, would carry no credentials
