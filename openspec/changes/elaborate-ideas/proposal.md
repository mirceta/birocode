# elaborate-ideas — Management "Elaborate ideas" tab: a document + whiteboard per idea

Fleet task 928ddeef59b64594afddc59b54ce71d7 (Operator's ask, 2026-12-03).

## Why

The Ideas tab is a flat list of one-paragraph notes. When an idea grows past a sentence
the Operator has nowhere in the harness to work it out: no headings, no lists, no
sketch. Today that elaboration happens outside the harness (a doc, a napkin), where the
arch agent cannot read it when the Operator refers to it.

## What Changes

- A new Management tab **Elaborate ideas**, next to Ideas: a list of elaborate ideas
  (title, origin idea `#handle` when it was promoted from one, last edited, a short
  excerpt). Clicking an item opens a popup with the full elaborate idea.
- **Promote from Ideas**: every idea card gets an **Elaborate** action that creates an
  elaborate idea seeded with the idea's text and a back-reference to the idea. The
  original idea STAYS in the Ideas list, marked as elaborated with a link that opens the
  elaborate idea; it is never deleted or consumed by this action (priority / active /
  consumed / idea_to_task keep working exactly as before). Elaborate ideas can also be
  created from scratch in the new tab.
- The popup has two panes: a **Document** (small Google-Docs-style rich text: headings,
  bold / italic / strike / code, bullet and numbered lists, links, code blocks, pasted
  images; autosave with a visible saved state) and a **Whiteboard** (pen, line, arrow,
  rectangle, ellipse, text label, colours, eraser, undo, clear; saved as vector shapes so
  it can be re-edited; PNG export).
- **Persistence on the harness backend**: a new `elaborate-ideas.json` store under the
  data dir (same pattern as `recurring.json` / `memory.json`), CRUD over
  `/api/elaborate`. Per-harness, not replicated over the ideas sync channel.
- **Arch tools**: `list_ideas` (arch + Tasks agent) exposes the elaborated link
  (`elaboratedId` + `elaboratedTitle`); new arch tools `list_elaborate_ideas` and
  `read_elaborate_idea` return a plain markdown rendering of the document plus a textual
  summary of the whiteboard, so the arch can read an elaborate idea the Operator refers to.

## Non-goals

- Real-time collaborative editing, comments, version history.
- Replicating elaborate ideas between harnesses (the hub channel stays ideas-only).
- A full drawing suite: no layers, grouping, image import onto the whiteboard, or
  connectors that follow shapes.
- Making the tab part of Basic mode (it is Advanced, per the UI-modes convention).
