# Resume a goal in place (fleet task 7c727af1, arch goal 33fafe25 card B)

## Why

"Right now a new goal conversation needs to be spawned to resume an old goal conversation, which is just terribly
inconvenient." Continue (`start_arch_goal` with `continuesGoalId`, the Subagents tab's "Continue from the plan")
starts a NEW goal in a NEW conversation. And a turn that never ends (the Claude CLI login lapsed and the turn hung)
showed the goal busy forever, with no way out except stopping and continuing.

## What changes

- **Resume in place.** `POST /api/arch/goals/{id}/resume { message?, maxIterations?, cancelRunningTurn? }` and the arch
  tool `resume_arch_goal(id, message?, maxIterations?, cancelRunningTurn?)`.
  - The SAME goal id runs again in the SAME conversation (same session). No new conversation and no continuation goal
    is created.
  - The step plan is kept exactly as it was. The iteration count continues.
  - A goal that used up its cap gets 10 more turns, unless `maxIterations` names a new cap (at least one more turn).
- **States covered:**
  - stopped (by the Operator or stop_arch_goal), error, capped;
  - **done**: allowed; a message saying what is still wanted is recommended;
  - held (NEEDS_HUMAN) and running-but-not-looping;
  - **stuck mid-turn**: `POST /api/arch/goals/{id}/cancel-turn`, or resume with `cancelRunningTurn`. The Operator's stop
    kills the CLI process tree, and if the run hasn't ended within 8 s its slot is closed as "stopped". The goal is
    then stopped without a summary, and resumable.
  - A running, looping goal is not reopened; the message is queued.
- **The message** is queued on the reopened goal and delivered with its next loop turn, through the existing goal-queue
  path.
- **Refusals:** the goal's agents or tasks are now driven by another goal; the gate is closed; the running-goal limit
  is reached.
- **Visible:**
  - `list_arch_goals` / the goal view: `resumable`, `turn { running, startedAt, runningForSeconds }`, `resumes`,
    `resumedAt`.
  - **Subagents tab, step-plan header:** a "⏱ turn running 23 min" chip (red "stuck?" after 10 min), and **▶ Resume**,
    which opens a box with the optional message, a turn cap for a capped goal, and "cancel the running turn first"
    when a turn is going.
- **Arch guidance (role v23):** prefer `resume_arch_goal` over a continuation; `cancelRunningTurn` only when the
  Operator says a turn is stuck; only on the Operator's ask.
- **Unchanged:** `start_arch_goal` with `continuesGoalId`, and the Continue button.

## Impact

- **Server:**
  - `ArchStateStore.ReopenGoal` (+ `GoalResumes` / `GoalResumedAt`);
  - `LoopConfigStore.ReopenGoal` (+ `ResumeExtraTurns`);
  - `RunSession.StartedAt`;
  - `ArchAgentService.Resume.cs` (ResumeGoal, CancelGoalTurn, the tool); GoalView fields;
  - `ArchController` routes; `ArchMcpServer` tool; role v23 (+ pins).
- **Client:** `goalPlan.js` helpers (+ tests), `GoalPlanPanel` Resume box and turn chip, `subagents.css`.
