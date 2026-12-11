## ADDED Requirements

### Requirement: A send to a local agent is reported sent only when it landed in the agent's live conversation
A send to a local repo agent SHALL be resolved to the agent's live conversation: the one its dock shows, else its main conversation, else its running one. That conversation SHALL be resumable: its transcript exists and belongs to this checkout. The send SHALL answer sent only after the message is found in that conversation's transcript, and the result SHALL name the conversation and the message's position. Otherwise it SHALL answer a non-sent status with the reason: undelivered when the turn ended before the message landed (with the error), unconfirmed when it was not seen in time, or no-session when none of the agent's recorded conversations can be resumed (naming them, and starting nothing). A busy agent SHALL still answer busy with nothing queued.

#### Scenario: A stale main pointer
- **WHEN** the agent's main pointer names a conversation whose transcript is gone and its dock shows another one
- **THEN** the send lands in the dock's conversation, answers sent with that conversation and the message position, and the pointer is repaired to it

#### Scenario: The CLI cannot start the turn
- **WHEN** the turn fails before the message reaches the conversation
- **THEN** the send answers undelivered with the failure, and promises no wake

### Requirement: A transcript read never passes off an unreadable conversation as an empty one
Reading a local agent's transcript SHALL use the same live conversation as the dock and the sender. It SHALL answer ok with messages, empty-session for a real conversation that has no messages, no-conversation for an agent that never had one, or no-session when none of its recorded conversations can be read, naming the ids considered.

#### Scenario: A talking agent
- **WHEN** the arch reads the transcript of an agent whose dock conversation has messages
- **THEN** it gets those messages, never "0 messages"

### Requirement: Every send attempt of a goal is visible
Every send_task and dispatch_task an arch conversation makes SHALL be recorded on it with the time, target, status, conversation, and the message position or the reason. The records SHALL be shown under the goal in the Subagents tab with a landed count, and SHALL appear in the goal view and read_goal_transcript.

#### Scenario: A mixed history
- **WHEN** a goal made five sends of which one landed
- **THEN** its Subagents view says "1 of 5 landed" and lists each attempt with its status and reason
