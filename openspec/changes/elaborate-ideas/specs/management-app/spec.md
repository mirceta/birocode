## ADDED Requirements

### Requirement: Elaborate ideas tab

The Management App SHALL offer an **Elaborate ideas** tab next to Ideas (`?tab=elaborate`,
Advanced mode). It lists elaborate ideas (title, origin `#handle` when any, last edited,
short excerpt) newest-edited first, lets the Operator create one from scratch, rename and
delete, and opens an item in a popup.

#### Scenario: Open from the list

- **WHEN** the Operator clicks an item
- **THEN** a modal opens with a Document | Whiteboard switch, the title editable in its header, and a visible save state

#### Scenario: Open from an idea card

- **WHEN** the Operator clicks the "elaborated → open" link on an idea card
- **THEN** the Elaborate ideas tab is shown and that elaborate idea's popup opens

### Requirement: Document pane

The Document pane SHALL be a rich-text editor supporting headings (H1–H3), bold, italic,
strikethrough, inline code, bullet and numbered lists, links, code blocks, blockquotes and
pasted images, with a toolbar; changes autosave (debounced) to the harness and the header
shows `Saved`, `Saving…` or `Unsaved changes`.

#### Scenario: Autosave

- **WHEN** the Operator types and stops for about a second
- **THEN** the document is saved and the state reads Saved; closing the popup flushes any pending save

### Requirement: Whiteboard pane

The Whiteboard pane SHALL offer freehand pen, straight line, arrow, rectangle, ellipse and
text label tools, a colour and stroke-width choice, an eraser (removes the shape under the
pointer), undo and clear, saved as vector shape data (re-editable), plus a PNG export.

#### Scenario: Re-editable after reopen

- **WHEN** the Operator draws shapes, closes the popup, reloads the page and reopens it
- **THEN** the same shapes are present and can be erased or added to
