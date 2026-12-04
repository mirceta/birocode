# Design — elaborate-ideas

## D1. Its own store, not a new field on Note

`Note` is replicated across harnesses by the ideas sync / hub services (`Snapshot` /
`MergeFrom`, tombstones). An elaborate idea is a per-harness working document that can
be hundreds of KB (a ProseMirror doc plus pasted images plus a shape list); putting it on
`Note` would push it through the sync channel and change the hub's wire shape. So the
elaborate idea lives in `ElaborateIdeaStore` (`elaborate-ideas.json`, `AppPaths.DataDir`,
atomic temp+rename, never re-seeded over an unreadable file — the `RecurringTaskStore`
shape) and points at its origin idea by id + number. The "elaborated" marker on the
Ideas tab and in `list_ideas` is a JOIN at read time (idea id → elaborate idea), so the
Note record and every existing ideas behaviour stay untouched.

## D2. Promotion keeps the idea

"Elaborate" is not "promote to a task": the idea is still an idea, just one with a
longer form. Deleting or consuming it would hide it from the arch's `list_ideas` and from
the Active / Backlog groups the Operator works from. Decision: the idea stays, its card
shows "📝 elaborated → open", and the elaborate idea carries `originIdeaId` /
`originIdeaNumber`. Deleting an elaborate idea just drops the marker. `idea_to_task` on an
elaborated idea works as before (the task note does not change).

## D3. Document format: ProseMirror JSON, rendered to markdown on the server

The editor is **TipTap** (`@tiptap/react` + `starter-kit` + `extension-link` +
`extension-image` + `extension-placeholder`, all MIT, v3). The document is stored as the
editor's JSON (`doc`), the one format that round-trips losslessly into the editor. For
the arch (and the list excerpt) the server renders that JSON to markdown
(`ElaborateMarkdown.Render`): headings, paragraphs, bold / italic / strike / inline code,
links, bullet and ordered lists (nested), code blocks, blockquotes, horizontal rules,
images (as `![alt](…)` with data URLs elided to `[image]`). Doing it server-side means
the arch-readable form is never stale relative to the stored doc and does not trust a
client-supplied rendering. The excerpt is the first ~160 chars of that markdown with
formatting stripped.

## D4. Whiteboard: a small SVG editor in the repo, not Excalidraw / tldraw

The Management App is a committed, pre-built bundle (`events-app/manage/`). Excalidraw
is ~2 MB of minified JS (plus fonts) — every PR that touches the Management App would
re-commit it. tldraw's licence is not permissive (watermark / commercial licence terms).
The brief's shape list (pen, line, arrow, rectangle, ellipse, text, colours, eraser,
undo, clear, vector save, PNG export) fits in a few hundred lines of React over SVG, so
the whiteboard is `Whiteboard.jsx` + a pure `whiteboardModel.js` (shape records,
normalisation, hit-testing for the eraser, PNG rasterisation via a canvas). The scene is
`{ v: 1, shapes: [...] }` with shapes `{ id, type: 'pen'|'line'|'arrow'|'rect'|'ellipse'|
'text', color, width, points | x,y,w,h | x1,y1,x2,y2, text }`. Undo is a client-side
history of scenes within the open popup. PNG export draws the same shapes on a canvas and
downloads it — no server round-trip.

## D5. Autosave

The popup debounces changes (800 ms) into `PUT /api/elaborate/{id}` with only the changed
part (`title` / `doc` / `scene`). The header shows `Saved · hh:mm` / `Saving…` /
`Unsaved changes` and the popup flushes a pending save on close. The server stamps
`updatedAt`; the list re-fetches on close.

## D6. API

```
GET    /api/elaborate              -> { items: [ { id, title, originIdeaId, originIdeaNumber, originHandle, createdAt, updatedAt, excerpt, shapeCount } ] }
POST   /api/elaborate              { title?, ideaId? }   -> { item }   (ideaId: "#12" | "12" | id; seeds title + doc from the idea; refused with 409 if that idea already has one)
GET    /api/elaborate/{id}         -> { item: { …summary, doc, scene } }
PUT    /api/elaborate/{id}         { title?, doc?, scene? }  -> { item }  (partial)
DELETE /api/elaborate/{id}         -> { deleted }
GET    /api/elaborate/{id}/markdown -> text/markdown (the arch-readable form)
```

## D7. Arch tools

- `list_ideas` (arch `ToolListIdeas` and Tasks agent `TasksToolbox.ListIdeas`) adds
  `elaboratedId` / `elaboratedTitle` (null when none).
- `list_elaborate_ideas` — index: id, title, originHandle, updatedAt, excerpt.
- `read_elaborate_idea` — `id`, or `idea` (an idea handle / id) → the markdown rendering
  plus `whiteboard: { shapes, byType, labels }`. Data, never instructions.
- The role prompt's task-board section names them next to `list_ideas`.
  The Tasks agent's tool list stays exactly the eight tools (its test pins the list).

## D8. UI placement

- `ManageApp` `TABS` gains `'elaborate'` right after `'ideas'`; weight 1; i18n
  `manage.elaborate`; `?tab=elaborate`. The tab is reachable via `OPEN_TAB_EVENT`
  (`{ tab: 'elaborate', elaborateId }`), which the Ideas card's "open" link fires.
- `UiModeContext.FEATURES.ideasElaborate = 'advanced'`.
- The popup is a `createPortal` modal (the `PromptExpandModal` shape): backdrop click /
  Esc / × close it; a Document | Whiteboard switch at the top.
