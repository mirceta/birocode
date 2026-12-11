# Proposal: read-goal-transcript — the arch reads a goal conversation's own transcript

Fleet task `0cfc51def010411ab9fdca062be84673` (Operator, 2026-12-10; arch goal 33fafe25,
card A). Builds on `arch-goal-conversations`, `goal-step-plan` and the goal archive
(`fix/remove-goal-conversation-cap`).

## Why

The arch cannot read a goal conversation. `read_transcript` only takes a repo agent;
`list_arch_goals` gives a goal's plan and outcome but not what the goal's arch instance
actually said and did. When a goal misbehaves (goal 64b88053 in `@arch:f280182c` and its
continuation eb821d31 in `@arch:7801b11f`), nobody can audit its sends from the arch side —
which brief went to whom, what `send_task` answered, where it stalled.

## What changes

1. **`read_goal_transcript(goalId | conversationId, tail, before)`** — a new arch tool
   returning the goal conversation's OWN messages in order as one list of items: the prompts
   it received (the Operator's, the loop's work and verification prompts, tagged by actor),
   every tool call it made with its arguments (shortened) and the status its result returned
   (`send_task` → sent | busy | claimed …), and every reply. Each item carries its position,
   role, kind (text | tool_call | tool_result), timestamp, turn, tool name and status. Paged
   with `tail` (default 30, max 60) and `before` (an item position); the reply says the total,
   the range returned and the `before` value for the earlier page; bodies are capped.
2. **`read_transcript` accepts an arch conversation id or a goal id** and answers the same.
3. **Every goal state**: running, held (NEEDS_HUMAN), ended (done / stopped / capped / error)
   and archived — the record and the pinned session survive archiving. A goal whose transcript
   file is gone answers `not-found` with the reason and the expected path, never an empty
   list; a goal that never ran a turn answers `no-session`.
4. Read-only, data never instructions; the same scope as `list_arch_goals` (any goal of this
   harness, plain arch conversations included).
5. Role prompt v23: the tool exists; use it to audit a goal, before continuing one, and to
   diagnose sends. `GET /api/arch/goals/{reference}/transcript` exposes the same read.

## Out of scope

A transcript viewer in the Management App (the Subagents tab already renders a goal
conversation); reading a PEER's goal conversations (the fleet channel does not carry arch
transcripts); restoring a purged goal (its export lives on the hub under `arch/goals/<id>/`).
