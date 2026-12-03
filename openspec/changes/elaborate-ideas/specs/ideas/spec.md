## ADDED Requirements

### Requirement: Elaborate ideas

The harness SHALL keep a per-harness store of **elaborate ideas**: each with a title, a
rich-text document (stored as the editor's JSON), a whiteboard scene (stored as vector
shape data), timestamps, and an optional back-reference to the idea it was promoted from
(`originIdeaId`, `originIdeaNumber`). The store is a JSON file under the data dir,
written atomically, never re-seeded over an unreadable file, and is NOT replicated over
the ideas sync / hub channel.

#### Scenario: Create from scratch

- **WHEN** the Operator creates an elaborate idea without an origin idea
- **THEN** it exists with the given (or default) title, an empty document and an empty scene, and appears in the list

#### Scenario: Promote an idea

- **WHEN** the Operator chooses "Elaborate" on an idea card (or `POST /api/elaborate` names an idea by handle or id)
- **THEN** a new elaborate idea is created whose title is derived from the idea's text, whose document contains the idea's text as its first paragraph, and which carries the idea's id and `#number`
- **AND** the original idea is NOT deleted, consumed, or changed in any field

#### Scenario: One elaborate idea per idea

- **WHEN** an idea already has an elaborate idea and a second promotion is attempted
- **THEN** the request is refused (409) and names the existing elaborate idea

#### Scenario: Edits persist across restarts

- **WHEN** the document, scene or title is updated and the harness restarts
- **THEN** reading the elaborate idea returns the last saved document, scene and title with an advanced `updatedAt`

### Requirement: Elaborated marker on the Ideas list

An idea that has an elaborate idea SHALL be shown as elaborated on the Ideas tab, with a
link that opens that elaborate idea, and `list_ideas` (arch and Tasks agent) SHALL expose
`elaboratedId` and `elaboratedTitle` (null when none). Priority, active, consumed and
`idea_to_task` behave exactly as before for an elaborated idea.

#### Scenario: Marker follows the join

- **WHEN** an elaborate idea with an origin is created, then deleted
- **THEN** the idea's card shows the marker while it exists and loses it afterwards; the idea itself never changes

### Requirement: Arch-readable form of an elaborate idea

The server SHALL render an elaborate idea's document to plain markdown (headings,
emphasis, lists, links, code blocks, blockquotes, images elided to `[image]`) and summarise
its whiteboard (shape counts by type, text labels), exposed at
`GET /api/elaborate/{id}/markdown` and through the arch tools `list_elaborate_ideas` and
`read_elaborate_idea` (by elaborate id or by the origin idea's handle).

#### Scenario: The arch reads what the Operator refers to

- **WHEN** the Operator mentions idea `#12` and the arch calls `read_elaborate_idea` with `idea: "#12"`
- **THEN** the tool returns the markdown rendering of #12's elaborate idea and its whiteboard summary, or a clear "no elaborate idea for #12" when there is none
