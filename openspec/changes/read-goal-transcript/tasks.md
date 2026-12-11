## 1. Build

- [x] 1.1 `ArchGoalTranscripts` (pure): Build (fold messages + tool calls into ordered items),
      Page (tail + before), StatusOf / ResultText (the MCP envelope), Resolve (goal id, prefix,
      conversation id, suffix), Bucket, caps.
- [x] 1.2 `ArchAgentService.GoalTranscript.cs`: `ReadGoalTranscript` (session from the loop pin
      or the conversation record; not-found / no-session / empty answered explicitly), the
      tool, `IsGoalTranscriptRef`; `ToolReadTranscript` dispatches a goal or arch conversation
      reference to it.
- [x] 1.3 MCP catalogue: `read_goal_transcript` (47 tools); `read_transcript`'s description says
      it takes a goal or arch conversation id; role prompt v23 "READ A GOAL'S TRANSCRIPT".
- [x] 1.4 `GET /api/arch/goals/{reference}/transcript` — the same read for the dashboard and
      for the dev-instance check.

## 2. Verify

- [x] 2.1 `ArchGoalTranscriptTests` (6) on a jsonl fixture read through the real
      `SessionService`: the fold (order, kinds, statuses sent / busy / error / pending, args and
      detail), paging across three pages, caps and envelope statuses, resolving by id / prefix /
      conversation / suffix for running, ended and archived goals plus ambiguity and unknowns,
      the missing-session detection, the catalogue + role prompt. Pins updated (47 tools, order,
      v23). Full suite green.
- [x] 2.2 Dev instance (isolated port + data dir, this box has no real goal conversation): a
      goal conversation record pinned to a fixture transcript → `GET /api/arch/goals/<id>/transcript`
      returns the items with statuses; a goal pinned to a missing session → 404 not-found with
      the reason; the example call and its output are in the PR.
- [ ] 2.3 Live after merge + deploy on the hub: `read_goal_transcript(goalId: "64b88053")`
      against the real misbehaving goal.

## 3. Ship

- [ ] 3.1 PR against main; the Operator merges and deploys.
