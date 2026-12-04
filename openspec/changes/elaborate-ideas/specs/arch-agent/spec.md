## ADDED Requirements

### Requirement: Elaborate-idea tools

The arch MCP catalogue SHALL include `list_elaborate_ideas` (index: id, title,
originHandle, updatedAt, excerpt) and `read_elaborate_idea` (`id` or `idea` handle →
markdown rendering + whiteboard summary), and `list_ideas` SHALL expose `elaboratedId` /
`elaboratedTitle`. The role prompt names the tools next to `list_ideas`. Both tools are
read-only; the arch never writes elaborate ideas.

#### Scenario: Catalogue and prompt agree

- **WHEN** `tools/list` is called
- **THEN** both tools are present with input schemas, and the role prompt mentions both names
