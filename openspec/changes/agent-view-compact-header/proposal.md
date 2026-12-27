# The agent view's header, compact: five switchable layouts beside Classic

## Why

Fleet task e9e24b52 (the Operator, 2026-12-27): in the agent view the header area above the
chat / local app has grown row by row — lane tabs, local-app tiles, discover, understanding /
goal, engine + capabilities, the git block — and at 1366×768 it eats more than half the
height before the first message. The Operator wants it compact, wants to **see** five really
different arrangements before choosing, and wants to switch between them at run time.

## What the code says today (measured)

Headless Chromium on the isolated preview harness, header = top of the screen minus top of the
agent view, identical at 1366×768 and 1920×1080:

| row | px |
|---|---|
| bar (`phone__bar`) | 35 |
| loop (`phone__loop`) | 30 |
| briefing (`phone__brief`) | 19 |
| lanes | 35 |
| apps | 33 |
| discover | 42 |
| understanding / goal | 42 |
| engine + capabilities | 52 |
| git | 105 |
| **total** | **395** (311 for the six in-scope sections) |

## What changes

A **header layout** chosen per browser, with six values. `Classic` is the header exactly as it
is today. **`Columns` is the default** (the Operator's pick on 2026-12-27 after seeing all six
measured; the brief had said Classic stays default). The five compact ones:

| layout | arrangement | header px (both sizes) | gained |
|---|---|---|---|
| Columns | lanes on top; apps + discover + understanding left, engine + git right | 232 | 163 |
| Toolbar | one dense row: lane chips, app chips, git chip (popover); discover / understanding / engine inline when wide, behind ⋯ when narrow | 93 | 302 |
| Collapsible | one summary line (lane · apps · branch · engine) + Expand, unfolds the Classic stack | 63 | 332 |
| Side rail | lanes on top; apps, split, discover, 🧠, engine, ⎇ as a 40 px icon rail beside the screen | 71 (+40 wide) | 324 |
| Merged | the tab row carries Local apps ▾, 🧠 ▾, the engine select and a git status chip with popover | 71 | 324 |

Every compact layout also folds the three rows above the lanes — the bar (35), the loop row
(30) and the briefing row (19) — into the one bar row: the loop pill + Drive box and the
briefing pill sit at the bar's right end, and their popovers (and the gate / error lines) drop
down over the header instead of pushing it. Classic keeps the three rows. Before this fold the
compact layouts measured 281 / 142 / 112 / 120 / 120.

The picker is the ⊞ button at the right end of the header's first row in every layout; the
choice lives in `localStorage.claudeweb_dock_header_layout` and every open agent view follows at
once. **No control changes what it does**: the same elements with the same handlers are placed
differently and, in the compact layouts, some sit behind one click (a popover or menu). Every
control stays reachable in at most one extra click, keyboard works (the popovers are buttons
with `aria-haspopup` / `aria-expanded`, Escape closes), and nothing overlaps or scrolls
horizontally at 1366×768 or in a 1000 px wide window.

## Recommendation

I recommended Merged (71 px, nothing first-class behind a fold). The Operator chose **Columns**
(232 px, nothing hidden at all) and it is the default; the others stay in the picker.

## Out of scope / not done

- Classic keeps the bar, loop and briefing as three rows; only the compact layouts fold them.
- Server, API, and what any control does: untouched. Front end only.
- `openspec validate --strict` could not run (CLI not installed here).
- Tests are the pure plan model (node) plus a browser measurement run; no React render tests
  (no jsdom in the client).
