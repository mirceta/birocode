# Kanban card: a boss leg, and the associated arch conversation + goal conversation

## Why

The Operator (2026-12-18) wants two things on a Kanban card, the way the "Bironext local
effort" visualization already does for agents:

1. Mark **one leg the boss** of the effort — the lead — with a yellow **★ Boss** pill beside
   its agent button. It is a label only; nothing on the board behaves differently.
2. Below the card's legs, show the card's **associated arch conversation** (the arch agent)
   and its **associated goal conversation**, each a chip that **opens that conversation in the
   Management dashboard** on double-click — the way double-clicking a repo-agent button opens
   the agent. Today a card carries no link to any conversation, so the Operator cannot jump
   from a card to the goal driving it.

## What changes

- **Boss leg (a label).** An `Assignee` gains `Boss` (default false). At most one per card:
  setting one clears the rest. It does not change dispatch, verification, or the driver/driven
  roles. The Operator sets/clears it on the opened card (a per-leg ★ toggle); the arch sets it
  with a new `set_boss` tool; `list_tasks` returns `boss` on each leg and the task's boss handle.
- **Card ↔ conversation association (navigation links).** A `Node` gains `ArchConversationId`
  and `GoalId` (both null by default; added to the node's value `Equals` so sync/save behave).
  The Operator sets/changes/clears both on the card; the arch sets them with a new
  `associate_task` tool; and `start_arch_goal` auto-associates each named card with the new
  goal — only when the card has no association yet (never overwriting a human's choice).
  `list_tasks` returns `archConversationId` and `goalId`.
- **Opening.** The card renders the two chips with the conversation's name + state. A goal chip
  double-click fires the existing `arch:open-goal` event (Subagents tab); an arch-conversation
  chip double-click fires a new `arch:open-conversation` event the Management App handles by
  selecting that conversation in the Arch tab. An ended or archived goal still opens (its kept
  transcript, read-only). A card with no association shows the pickers only — no broken link.
- **Endpoints.** `POST /api/taskgraph/nodes/{id}/legs/boss`, `POST`/`DELETE
  /api/taskgraph/nodes/{id}/association`, mirroring the existing leg-role / owner endpoints.
- **Arch role prompt** gains a sentence on the boss label and the card associations; the role
  version marker is bumped.

## Non-goals

- Boss changes no behaviour (dispatch, verification, roles, the done rule are untouched).
- The association is a link only — nothing reads it to drive work.
- No change to how legs, roles, or multi-assignee cards already work.
