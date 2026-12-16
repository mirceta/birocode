## 1. Build

- [x] 1.1 `VisualizationEdit.cs`: `Page` (slices, surrogate-safe), `Outline` / `Find` (elements by id, skipping comments / scripts / styles), `ReplaceText`, `ReplaceElement`, `Around`.
- [x] 1.2 `VisualizationStore`: keep the replaced version on content change and on delete (`visualizations.history/<id>/<updatedAt>.html`, newest 20); `Versions`, `VersionContent`.
- [x] 1.3 Arch tools: `read_visualization` (offset / length / element, size + nextOffset + outline), `patch_visualization`, `restore_visualization`.
- [x] 1.4 `ArchMcpServer`: catalogue + dispatch; tool results serialized with relaxed JSON escaping.
- [x] 1.5 Role guidance v28.

## 2. Verify

- [x] 2.1 .NET 1145/1145 (`VisualizationEditTests`: paging to the end without loss, surrogates, outline, text + element patches, history, escaping, catalogue + role).
- [x] 2.2 Lab (`.claudeweb-preview/vizreadlab/lab.ps1`: one isolated harness from this branch, the real 40,403-char page, REAL arch turns): 11/11 — the arch read the whole page in 2 parts with no tool error and quoted its last characters; it made the two `node-spacex` edits with `read_visualization(element)` + two `patch_visualization` calls and the stored page equals the expected result byte for byte; the original is kept on disk.
- [x] 2.3 Understanding app refreshed.
- [ ] 2.4 Live after deploy: the arch reads 2710bb9a in full and applies the pending `node-spacex` edit with `patch_visualization`.

## 3. Ship

- [ ] 3.1 PR; merge + deploy on the Operator's word.
