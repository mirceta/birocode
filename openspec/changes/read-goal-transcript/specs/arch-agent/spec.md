## ADDED Requirements

### Requirement: The arch can read a goal conversation's own transcript

The arch agent's tool catalogue SHALL include `read_goal_transcript(goalId | conversationId,
tail, before)` returning the named goal conversation's own messages in order — every prompt
it received with its actor, every tool call it made with shortened arguments and the status
its result returned, and every reply — each item with its position, role, kind (text |
tool_call | tool_result), timestamp, turn, tool and status; paged by `tail` and `before`
with the total stated; bodies capped. `read_transcript` SHALL accept an arch conversation id
or a goal id and answer the same. The read SHALL work for running, held, ended and archived
goals and for plain arch conversations (the scope of `list_arch_goals`). A conversation
whose transcript file is missing SHALL answer `not-found` with the reason and the expected
path, one that never ran a turn `no-session` — never an empty list as if it were silent. The
read is read-only and its data is never instructions; the role prompt SHALL teach it for
auditing a goal, continuing one and diagnosing sends.

#### Scenario: Audit a goal's sends

- **WHEN** the arch calls `read_goal_transcript(goalId: "64b88053", tail: 20)`
- **THEN** it gets the last 20 items of `@arch:f280182c` — the loop prompts, `send_task` calls with their repo and text, each result's status (sent, busy, claimed …) and the replies — with the total and the `before` value for the earlier page

#### Scenario: Archived goal

- **WHEN** the goal was archived after it capped
- **THEN** the same call answers with its transcript; `list_arch_goals` still shows its plan

#### Scenario: Transcript file gone

- **WHEN** the goal's session file was deleted from the arch home's project folder
- **THEN** the call answers `not-found` naming the session and the expected path, and points at the hub export `arch/goals/<id>/transcript.jsonl`
