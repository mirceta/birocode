## ADDED Requirements

### Requirement: A request can name who should do what
`request_arch` SHALL accept `tasks`, a list of at most 5 items each with `to` (an agent) and
`brief` (the exact text for that agent, at most 3000 characters). Each task SHALL be recorded
as its own pending request carrying `to`, `brief` and a group id shared by the tasks of one
call. A list that is too long, or a task with no recipient, no brief or too long a brief,
SHALL be refused with nothing recorded.

#### Scenario: Three tasks in one call
- **WHEN** an agent calls `request_arch` with three tasks
- **THEN** three pending requests are recorded with the same group id, each holding its recipient and brief

#### Scenario: A brief that is too long
- **WHEN** one task's brief exceeds 3000 characters
- **THEN** the call is refused and no request is recorded

### Requirement: The Operator can send a brief as written
For a pending request with `to` and `brief`, the Operator SHALL be able to approve it as
"send as written". The harness SHALL then deliver the brief to that agent unchanged, inside a
fixed envelope naming the sender, the approval and what it does not authorise, without an arch
turn and without a goal conversation, and through every check of the existing send path. Such
a request SHALL NOT also be posted into the arch conversation.

#### Scenario: A free target
- **WHEN** the Operator approves a task for an agent that is free
- **THEN** that agent receives the brief word for word in the envelope, and the request shows as delivered

#### Scenario: An unknown recipient
- **WHEN** the recipient cannot be resolved to one agent
- **THEN** the approval is refused with the reason and the request stays pending

### Requirement: Delivery has its own visible state and waits for a busy target
An approved send-as-written request SHALL carry a delivery state shown on the Requests tab and
in `my_requests`: waiting, delivered, needs re-confirm, failed with the reason, or cancelled.
A target that is busy SHALL leave the request waiting, and the harness SHALL try again by
itself. A request whose target changed branch since approval, whose target the Operator is
working in, or that has waited 12 hours SHALL ask the Operator to confirm the delivery and
SHALL NOT be delivered until he does. The Operator SHALL be able to cancel a request that has
not been delivered.

#### Scenario: A busy target
- **WHEN** the target is mid-turn at approval and becomes free later
- **THEN** the request shows as waiting and is delivered without another click

#### Scenario: The target moved to another branch
- **WHEN** a waiting request's target is on a different branch than at approval
- **THEN** it is not delivered and shows as needing a re-confirm with what changed

#### Scenario: Cancel
- **WHEN** the Operator cancels a waiting request
- **THEN** it is never delivered and shows as cancelled
