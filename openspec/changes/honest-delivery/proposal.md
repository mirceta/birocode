# Honest delivery to local repo agents (fleet task 221de90e, arch goal 33fafe25 card C)

## Why

Goal 64b88053 (and its continuation eb821d31) "several times tried to send DESKTOP-POAPPP3/web-flow-autodev#2 a
message and could not, and … even believed that it successfully sent it". Five `send_task` calls returned `sent`, and
seventeen `read_transcript` calls returned "ok — 0 messages" while the agent was demonstrably working.

## Root cause (read-only cross-check on the live hub, 2026-12-10)

| record | web-flow-autodev#2 (repo 3782af1b…) |
|---|---|
| dock tab `knlic7eh…` (what the Operator sees; where its turns run) | `81439bee…`; its transcript is 110 MB, last written 2026-12-10 13:09 |
| main-conversation pointer (`main-conversations.json`) | `5acfe5fd…`, "seeded from the main dock tab", set 2026-10-18 and never moved |
| transcripts in `~/.claude/projects/C--…-web-flow-autodev` | only `81439bee….jsonl`; **`5acfe5fd` exists nowhere** (the CLI cleans up old transcripts) |
| the seven arch messages ("goal eb821d31", "TEST RECEIVED", …) | in **no** transcript of that checkout |
| live log at every send | `[ARCH] arch -> "web-flow-autodev" (session 5acfe5fd…)` then, in the same second, `ERROR: [CLI] Run failed: The source conversation is missing or belongs to another repository.` |

1. **The resolver.** `ResolveRepoSession` put the main pointer ahead of everything.
2. **How the pointer went stale.** The pointer only follows a turn that *resumes it*. When the dock moved to a new
   thread (`81439bee`, 6 Dec), it kept naming `5acfe5fd`, whose transcript was later cleaned up.
3. **The send.** Every send ran `--resume 5acfe5fd`, and the CLI refused before starting a turn. But `send_task` had
   already returned `sent` (plus the wake promise) when it launched the run.
4. **The read.** `read_transcript` read the missing file as "ok, 0 messages".

## What changes

- **The live session.** Sender, reader and loops resolve the conversation the DOCK shows (the main tab's), else the main
  pointer, else the running one. Only a conversation the CLI will resume counts: its transcript exists and belongs to
  this checkout. A subagent's conversation never counts. The resolution names every id considered.
- **Root-cause repair.** A main pointer that can no longer be resumed is repaired to the dock's conversation, at
  harness start and on every resolve, and logged. A usable pointer is never moved. On this hub, web-flow-autodev#2's
  pointer moves `5acfe5fd → 81439bee` on the first start of this build.
- **Honest send** (`send_task`, `dispatch_task`, and sends through the peer API):
  - `sent` only after the message is found in that conversation's transcript. The result carries
    `delivery { sessionId, messageIndex }`, and only then promises the wake.
  - Otherwise, a non-sent status with the reason:
    - `undelivered`: the turn ended first, and the CLI's error is given;
    - `unconfirmed`: not seen within 30 s (6 s via the peer API);
    - `no-session`: none of its recorded conversations can be resumed; nothing is started, and `considered` lists them.
  - `busy` is unchanged: nothing is queued.
- **Honest read.** `read_transcript` answers one of:
  - `ok` with messages (plus the total and the session);
  - `empty-session`: a real conversation with no messages yet;
  - `no-conversation`: the agent never had one;
  - `no-session`: none could be read, with the ids considered.

  It never answers "ok, 0 messages" for a conversation it could not read.
- **Visible attempts.** Every `send_task` / `dispatch_task` of an arch conversation is recorded on it: time, target,
  status, session, message position or reason; up to 50. It's shown as **Sends — n of m landed** under the goal's step
  plan in the Subagents tab, in the goal view (`sends`), and in `read_goal_transcript` (`sendAttempts`).
- **Role v25** and the `send_task` description: only `sent` is delivered; the other statuses are named; never tell the
  Operator or mark a step sent on anything else.

## Impact

- **Server:**
  - `ArchDelivery` (pure); `ArchAgentService.Delivery.cs`;
  - `StartRepoTurn` / `ReadTranscript` / `ResolveRepoSession`;
  - `MainConversationStore.RepairIfUnusable` + the startup repair;
  - `ArchStateStore` send attempts; `ArchMcpServer` (recording);
  - GoalView `sends`; `read_goal_transcript` `sendAttempts`; role v25 (+ pins);
  - `HonestDeliveryTests`.
- **Client:** `goalPlan.js` helpers (+ tests), the Sends list in `GoalPlanPanel`, `subagents.css`.
