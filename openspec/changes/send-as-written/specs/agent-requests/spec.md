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

### Requirement: A brief is delivered at most once per confirmation
Every delivery attempt of a send-as-written request SHALL carry an attempt id made of the
request id and the Operator's last confirmation. A harness that started a turn for an attempt
id SHALL remember it across restarts and SHALL answer a second send with the same id as
already delivered without starting another turn. A re-confirmation by the Operator is a new
attempt. A peer that predates attempt ids SHALL keep working as before.

#### Scenario: The same attempt arrives twice
- **WHEN** a peer receives a send whose attempt id it already started a turn for
- **THEN** it starts no turn and answers that the brief was already delivered

#### Scenario: A lost answer from another machine
- **WHEN** a delivery to another machine times out and the harness tries the same attempt again
- **THEN** the agent on that machine has received the brief exactly once

### Requirement: A brief is not an arch answer
A delivered brief SHALL NOT mark the receiving agent's own requests as answered by the arch
and SHALL NOT be recorded as an arch assignment of that agent's branch. The turn it starts
SHALL still not count as a turn by the human.

#### Scenario: The receiver has its own approved request
- **WHEN** a brief is delivered to an agent that has an approved request of its own
- **THEN** that request does not show as answered because of the brief

### Requirement: The answer comes back to the asker
After a brief is delivered and the receiving agent's turn has ended, the harness SHALL read
that agent's reply, store it on the request and show it on the Requests tab and in
`my_requests`. The harness SHALL then deliver the reply to the asking agent as one message,
marked as the answer to that request, when the asking agent is free; a busy asker SHALL make
it wait. The reply SHALL be delivered at most once. The asker's machine SHALL receive the
delivery state and the answer of its request, so `my_requests` there shows them.

#### Scenario: The receiver replies
- **WHEN** the receiving agent's turn ends with a reply
- **THEN** the request shows the reply, and the asking agent receives it as one message naming the request

#### Scenario: The asker is busy
- **WHEN** the reply is ready while the asking agent is mid-turn
- **THEN** the reply waits and is delivered when the asking agent is free

### Requirement: my_peers shows what each agent is doing
`my_peers` SHALL show, for every agent the Babysitter's last report covers, the Babysitter's
state word (working, question, error, capped, waiting-send, stuck, finished, idle), its
one-line note and since when, and SHALL say when that report was made. It SHALL be read from
the stored report only: no agent is prompted and no machine is called for it. An agent the
report does not cover SHALL show no state rather than a guessed one.

#### Scenario: A stuck peer
- **WHEN** an agent calls `my_peers` and the last Babysitter report says a peer is stuck
- **THEN** that peer's row carries the state "stuck" with the note, and the answer says how old the report is

#### Scenario: No report yet
- **WHEN** the Babysitter has not made a report on this harness
- **THEN** `my_peers` answers as before and says no state is known

### Requirement: The Operator can approve in the asking agent's chat
A repo agent's chat SHALL show, above the composer, every request of that agent that waits
for the Operator, both on the full chat page and in the embedded dock chat on the Dashboard: the
pending ones, and the approved send-as-written ones whose delivery is waiting, needs a
re-confirm or failed. For a task it SHALL show the recipient, let the Operator read the brief,
and offer "Send as written" and "Dismiss"; for a plain request "Approve → arch chat" and
"Dismiss"; for one on the way its delivery state with the same actions as the Requests tab.
With nothing waiting it SHALL show nothing. All chats on a page SHALL share one request to
the harness for this, made only while the page is visible. The card is an Advanced-mode feature.

#### Scenario: A task appears where the Operator is
- **WHEN** the agent the Operator is chatting with records a task for another agent
- **THEN** a card with the recipient and "Send as written" appears above that chat's composer within seconds

#### Scenario: Approving from the dock
- **WHEN** the Operator clicks "Send as written" on the card in an embedded dock chat
- **THEN** the brief is delivered as from the Requests tab, and the card shows its delivery state until it is delivered

#### Scenario: Nothing waits
- **WHEN** the agent has no request waiting for the Operator
- **THEN** the chat shows no card

### Requirement: The Operator can read every message that travelled between agents through the hub
The Agent to agent tab (Management → Agents; labelled "Repo Agent Requests" until openspec manage-tab-groups) SHALL offer a message log: one row per message that went, or was
asked to go, from one agent to another through this hub, newest first. It SHALL cover a brief
sent as written, the answer passed back for it, a task the arch sent to a repo agent (goal
conversations included), a task that arrived from another machine's arch, and a request an
agent made to the arch. Each row SHALL show when, from which agent, to which agent, what kind
it is, who approved it, whether it was delivered, and — for a brief — whether the receiving
agent replied and whether that reply reached the asker. The Operator SHALL be able to open a
row to read the exact text and the reply, and to narrow the log by kind and by agent. The log
SHALL be built from what the hub already records; opening it SHALL prompt no agent and call no
other machine.

#### Scenario: A brief and its answer
- **WHEN** a brief was delivered and the receiving agent replied
- **THEN** the log shows the brief with "replied" and a second row for the answer going back to the asker

#### Scenario: A brief that got no reply
- **WHEN** a brief was delivered and the receiving agent has not replied
- **THEN** its row says no reply yet

#### Scenario: An arch task
- **WHEN** the arch sent a task to a repo agent from a goal conversation
- **THEN** the log shows a row from the arch to that agent with the task text

### Requirement: The Operator can switch approval off for briefs
The Agent to agent tab (Management → Agents; labelled "Repo Agent Requests" until openspec manage-tab-groups) SHALL carry one switch, off by default, that lets briefs between
agents go without the Operator's approval. While it is on, the harness SHALL approve a pending
task by itself and deliver it as written when all of these hold: the asking agent and the
receiving agent are both in the arch's scope; the asking agent has had fewer automatic sends in
the last hour than the cap shown beside the switch; and the brief is not the return leg of an
automatic brief the receiving agent sent to the asking agent within the last hour. A task that
fails one of these SHALL stay pending for the Operator with the reason shown on its card.
Everything that asks for a re-confirm of a delivery SHALL keep asking. A message sent this way
SHALL be recorded and shown as sent without approval, never as approved by the Operator. The
tab SHALL show who changed the switch and when, and turning it on SHALL ask for a confirmation
that names what it allows. Requests to the arch without a recipient SHALL keep needing the
Operator.

#### Scenario: Approval off, a normal brief
- **WHEN** the switch is on and an agent in scope records a task for another agent in scope
- **THEN** the brief is delivered without a click, and the message log shows it as sent without approval

#### Scenario: Too many in an hour
- **WHEN** an agent has reached the cap of automatic sends in the last hour
- **THEN** its next task stays pending and its card says the cap was reached

#### Scenario: Two agents answering each other
- **WHEN** agent B, having just received an automatic brief from agent A, records a task back to A
- **THEN** that task stays pending for the Operator

#### Scenario: Switched back
- **WHEN** the Operator turns the switch off
- **THEN** every task recorded from then on waits for approval again

### Requirement: The asking agent learns that its brief did not arrive, and can withdraw it
The harness SHALL tell the asking agent when its approved brief is not through: when the
delivery fails, asks the Operator for a re-confirm, or has waited 30 minutes for a busy target.
It SHALL do so once per such state, with one message naming the request, the recipient and the
reason, and saying that it should not wait for it. An agent SHALL be able to withdraw its own request through
`my_requests` while it is pending or approved but not delivered; a withdrawn request SHALL be
closed, SHALL leave the Requests tab's waiting lists and the approve card, and SHALL NOT be
deliverable afterwards. A request that was delivered SHALL NOT be withdrawable. A withdrawal
made on the asking agent's machine SHALL reach the hub that decides.

#### Scenario: A recipient the hub may not send to
- **WHEN** a brief's delivery fails because the recipient is outside the hub's scope
- **THEN** the asking agent receives one message saying so, and can withdraw the request and ask another way

#### Scenario: Withdrawn, then clicked
- **WHEN** an agent has withdrawn a request whose delivery had failed
- **THEN** the request is no longer offered to the Operator and cannot be delivered

### Requirement: An undelivered brief does not stay deliverable for ever
A brief whose delivery failed or needs a re-confirm SHALL expire 12 hours after its last
attempt when nobody acted on it: it SHALL be closed as not sent and SHALL NOT be deliverable
afterwards. Its card SHALL show how long ago the attempt was.

#### Scenario: Nobody acts
- **WHEN** a failed delivery is left alone for 12 hours
- **THEN** it shows as expired, not sent, and offers no "Try again"
