## ADDED Requirements

### Requirement: A goal can be resumed in place
The harness SHALL resume a goal in place, from the Subagents tab and through the arch tool `resume_arch_goal`, when it is stopped, errored, capped, done, held, or running without its loop. The same goal id SHALL run again in the same conversation and session. Its step plan SHALL be kept unchanged and its turn count SHALL continue. No new conversation and no continuation goal SHALL be created. A goal that used up its turn cap SHALL get more turns: the cap the caller names, or ten more. An optional Operator message SHALL be delivered to the goal conversation with its next turn. Resume SHALL be refused, with the reason, when the goal's agents or tasks are driven by another running goal, the autopilot gate is closed, or the running-goal limit is reached.

#### Scenario: Resume a stopped goal with a message
- **WHEN** the Operator resumes a stopped goal with the message "go on from step 2"
- **THEN** the same goal runs again in the same conversation, its plan unchanged, and its next turn carries the message

#### Scenario: A capped goal
- **WHEN** a goal that used all 20 of its turns is resumed without a cap
- **THEN** it continues at turn 20 with a cap of 30

### Requirement: A stuck turn can be cancelled and the goal resumed
The goal view SHALL show whether the goal conversation's turn is running and for how long. The running turn SHALL be cancellable: the run is stopped, and if it has not ended within a short grace period it is closed anyway. The goal SHALL then be stopped and resumable. Resuming a goal whose turn is still running SHALL be refused as busy, naming the running time, unless the caller asks to cancel the running turn first.

#### Scenario: A turn that never ends
- **WHEN** a goal's turn has hung and the Operator resumes it choosing "cancel the running turn first"
- **THEN** the hung turn is cancelled, the same goal resumes, and its next turn runs

### Requirement: The arch resumes rather than continues
The arch agent's guidance SHALL tell it to resume a goal in place with `resume_arch_goal` when the Operator asks to pick a goal up again, rather than starting a continuation, and only on the Operator's ask.

#### Scenario: The Operator asks to pick a goal up again
- **WHEN** the Operator tells the arch to carry on with a stopped goal
- **THEN** the arch calls resume_arch_goal for that goal instead of start_arch_goal with continuesGoalId
