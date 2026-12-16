# The arch can read a visualization of any size and change one part of it

## Why

Fleet task d01668dc (the Operator, 2026-12-16: "what is this limitation where you cant read it past
some limit? … get that limit removed"). `read_visualization` returned a whole page as one tool
result. For "Bironext local effort" (40,403 chars stored) that result was 56,646 characters, the
arch's runtime refused it ("result exceeds maximum allowed tokens") and spilled it to a file the
arch has no tool to open. `write_visualization` only takes a whole page, so a page that cannot be
read cannot be edited safely. Goal conversations hit the same wall.

Two causes: the result was inflated ~40% by the default JSON encoder (every `"`, `<`, `>` and
non-ASCII letter written as a six-character `\uXXXX`), and there was no way to read less than
everything.

## What changes

- **Read in parts.** `read_visualization` returns a page of any size: whole when small
  (`complete: true`), else the first part with `size`, `offset`, `length`, `nextOffset` and an
  `outline` (every element that carries an id, with its range). New arguments: `offset`, `length`
  (default 24,000 chars, max 32,000), `element` (one element by id). A partial reply's `detail` says
  how to get the rest.
- **Patch one part.** New `patch_visualization`: `find` + `replace` (an exact text that must occur
  exactly once, or `all=true`), or `element` + `html` (the whole element with that id). Nothing
  changes unless the target is found; the rest of the page stays byte for byte. Optional
  `ifUpdatedAt` guard. The reply shows the changed place and the sizes before and after.
- **Versions are kept.** The store sets aside the version every content change or delete replaces:
  `visualizations.history/<id>/<updatedAt>.html`, plain files, newest 20 per page, for writes from
  the arch and from the dashboard alike. New `restore_visualization` lists them and puts one back.
- **Compact results.** Every arch tool result is serialized with relaxed JSON escaping (it is text
  for the model, never HTML): the same page's content is about 41,900 characters instead of 56,646.
- **The arch is told.** Role guidance v28 and the tool descriptions.

Not done: raising the runtime's own limit (`MAX_MCP_OUTPUT_TOKENS`). It would only move the wall;
parts work at any size and need no runtime setting.

## Impact

- Specs: `arch-agent` (ADDED).
- Code: `VisualizationEdit.cs` (new), `VisualizationStore.cs` (history), `ArchAgentService.Visualizations.cs`,
  `ArchMcpServer.cs`, `ArchAgentService.cs` (role v28). No client change.
