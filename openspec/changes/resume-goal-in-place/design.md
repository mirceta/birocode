# Design — resume-goal-in-place

```
ended (stopped · error · capped · done)          running, loop not looping (held / died)        running, turn stuck
        │                                                     │                                   │ cancel-turn (or resume+cancelRunningTurn)
        │                                                     │                                   ▼  RequestStop → kill tree; >8 s → Complete() as stopped
        │                                                     │                                 goal stopped (no summary) ─┐
        ▼                                                     ▼                                                            │
  checks: agents/tasks free · gate open · running-goal limit ◄─────────────────────────────────────────────────────────────┘
        ▼
  ArchStateStore.ReopenGoal  (same id + conversation; plan kept; Resumes+1)
  LoopConfigStore.ReopenGoal (same entry; IterationsDone kept; cap: maxIterations | done+10 if used up; new ArmedAt; phase work)
        └─ no goal entry left → a fresh goal loop for the SAME goal
  message → QueueGoalMessage → the next turn carries it
```

**A done goal is resumable.** "Done" was a verdict; the Operator may disagree or want more. The tool text recommends a
message saying what is still wanted.

**No summary on a cancel.** A cancelled stuck turn ends the goal without the summary turn in the Operator-facing
conversation, because the Operator is resuming it. A plain stop still posts one.
