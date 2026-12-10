# Tasks — resume-goal-in-place

- [x] Store: reopen an ended goal in place (same id / conversation; plan, repos, tasks kept; resume count).
- [x] Loop: re-arm the goal loop in place, turn count continuing; a used-up cap gets 10 more (or maxIterations).
- [x] Stuck turn: run start time; cancel = the Operator's stop, then the slot is force-closed after 8 s; goal stopped (no summary), resumable.
- [x] API: POST goals/{id}/resume, POST goals/{id}/cancel-turn; arch tool resume_arch_goal; list_arch_goals shows resumable / turn / resumes.
- [x] Subagents: ▶ Resume box (message, cap, cancel the running turn first), "turn running …" chip (stuck after 10 min).
- [x] Role v23: prefer resume over a continuation; only on the Operator's ask.
- [x] Tests: stopped / error / done / capped transitions, message delivery, plan kept, no second conversation, run start + forced close (.NET 9); client helpers.
- [x] Lab 15/15 with real turns: stop → resume with a message (RESUMED-OK on the same conversation); a hung CLI turn cancelled and resumed (UNSTUCK-OK).
