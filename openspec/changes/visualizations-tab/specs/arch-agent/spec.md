## ADDED Requirements

### Requirement: Visualization tools

The arch MCP catalogue SHALL include `list_visualizations` (index: id, title, updatedAt,
embed counts), `read_visualization` (`id` or `title` → the full content),
`write_visualization` (`title` + `content`, optional `id` to update; creates otherwise) and
`delete_visualization` (`id`). Every call is audited. The role prompt SHALL carry a
Visualizations section naming the tools, the `<repo-agent handle>` and `<board-card id>`
embed syntax with an example, and the sandbox rule (inline HTML/SVG/JS only, no network).

#### Scenario: Catalogue and prompt agree

- **WHEN** `tools/list` is called
- **THEN** the four tools are present with input schemas, and the role prompt names all four and the `repo-agent` embed tag

#### Scenario: Write then read

- **WHEN** the arch calls `write_visualization` with a title and content, then `read_visualization` with the returned id
- **THEN** the same content comes back and the dashboard's Visualizations tab lists it
