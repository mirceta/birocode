# Design: read-goal-transcript

## D1 — One ordered list, folded from the two readers the Arch tab already uses

The Arch tab reads a conversation twice: `SessionService.GetMessages` (the text) and
`SessionService.GetToolCallHistory` (every `tool_use` with its `tool_result`, both timestamps
and the user turn it belongs to). `ArchGoalTranscripts.Build` folds the two into one list of
`Item(N, Role, Kind, At, Actor, Turn, Tool, Status, Text, Args, CallId)`: each user prompt,
then that turn's calls in order (a `tool_call` item with the shortened arguments, then a
`tool_result` item with the status and the readable result), then the reply. Calls of turn 0
come first; calls of a turn the messages never reached (a transcript cut mid-turn) come last.
The actor of a user prompt is the same audit match the transcript endpoint uses
(`MessageActors.Annotate`: wake | arch | loop …, human by default).

The STATUS of a harness tool result is read off the MCP envelope the tool wrote
(`{ ok, status, detail, data }` → `status`; `detail` becomes the item's text); a built-in
call is `ok` / `error`; a call without a result is `pending`.

## D2 — Paging by position

Items are numbered 1..N for the whole conversation; `Page(items, tail, before)` returns the
last `tail` items whose position is below `before` (null = the end), with the total and the
`before` value for the previous page. `tail` defaults to 30 and is capped at 60; text is
capped at 1500 chars, arguments at 400, results at 300 (each cap says how much it dropped),
so a page stays well inside the tool-output budget.

## D3 — Resolving the reference, every goal state

`Resolve(store, reference)`: an arch conversation id (or just its 8-hex suffix) → that
conversation; a goal id → its conversation; a unique goal-id prefix of 4+ chars → the same;
an ambiguous prefix names the matches. Archiving keeps the conversation record and its
session id (`ArchStateStore.SessionOf`), so archived goals resolve like finished ones. The
session is the loop's pin or the conversation's remembered session; `SessionService.TranscriptPath`
decides whether the file is there — a missing file answers `not-found` with the expected
path and the hint that an exported goal's transcript is on the hub, a conversation without a
session answers `no-session`, and an existing but empty file answers `empty`. The raw reader's
"no file → empty list" never reaches the arch.

## D4 — `read_transcript` dispatch

`ToolReadTranscript` checks the reference first: an arch conversation id, a goal id or a
goal-id prefix that is not also a registered repo's id or handle goes to `ReadGoalTranscript`
(audited as `read_transcript`); everything else is the repo-agent path, unchanged. Only when
`machine` is omitted or `self` — a peer's goal conversations are not readable over the fleet.
