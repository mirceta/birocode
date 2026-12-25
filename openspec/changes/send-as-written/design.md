# Design

## One row per task
A task is a request row whose `Text` is the brief (so the existing dedupe, caps, pull and trim
apply unchanged) plus `To`, `Brief` and a `GroupId`. `Fields` (probe / ifFits / …) are not used
on such a row.

## The decision stays final; delivery is its own state
`AgentRequestStore.Decide` keeps refusing a decided row. The mode `send` is fixed when the
Operator decides, so `ApprovedUndelivered` (the arch-chat path) never picks the row up.
`Delivery` then moves on its own: `waiting` → `delivered`, or → `reconfirm` / `failed` /
`cancelled`. The Operator's "deliver now" re-confirms the same pinned text; it never changes
the decision.

## Delivery goes through the existing send path
`SendTask(machine, repoId, envelope, branch: null, requireArmed: false, overrideClaimed)`.
`requireArmed: false` because the Operator's approval of this exact text is the authorisation
(the same reasoning as drive-as-goal's `ArmedByOperator`). No branch argument, so no branch is
recorded as assigned to the arch; the envelope names the target's branch in words, which is
what the unassigned-branch rule asks for. Every other check stays: managed, pinned, peer
accepts sends, gate, one writer per checkout.

Outcome mapping:

| Send outcome | Delivery | Retry |
|---|---|---|
| sent | delivered | — |
| busy | waiting | on the tick, one brief per tick |
| claimed (the Operator is working in the target) | reconfirm | "deliver now" sends with the claimed override |
| anything else (unmanaged, state-branch, not-accepting, unreachable, error) | failed, with the reason | "deliver now" tries again |

A waiting brief is not delivered, and asks for a re-confirm, when the target is no longer on
the branch it was on at approval, or 12 hours after the last confirmation.

## The envelope
Fixed text composed by harness code around the brief, with a nonce line before and after:
from which agent and machine, approved by the Operator as request <id>, not an Operator
instruction beyond that approval, does not authorise deploy / merge / push / delete / spend /
credential changes, the branch the target is on. It is advice to the receiving model, not
enforcement.

## What is deliberately not here
No kinds, rules or automatic delivery: a tool's name cannot bound what free text asks of an
agent with a shell (two critics, independently). No origin chain: every brief needs the
Operator's click.

## Slice 2 — at most once, and the answer back

**Attempt id.** `<request id>:<confirmed-at>` travels with the send (`requestId` on the peer
send body). The harness that starts the turn writes it to `brief-ledger.json` (last 1000) and
answers a repeat as `sent` with `duplicate: true`. Tick retries keep the id; the Operator's
"deliver now" makes a new one. An older peer ignores the field — there a timed-out send still
needs a look before retrying, and the delivery detail says so.

**Brief kind.** `kind: "brief"` on the send. The turn start keeps the stamps that stop the turn
being read as a human's (`_archSentAt`, `NoteArchSend`) but skips the one `my_requests` reads
as "the arch answered" and skips `RecordAssignment`.

**Answer.** On the tick, one delivered request at a time (each at most every 20 s): when the
target is not busy, `LastReply(target, since delivery)` — the lookup recurring cards already
use, local transcript or the peer transcript route — is stored as `Answer` (first 4000
characters). The relay to the asker is the same send path with kind brief, attempt id
`<request id>:answer`, `requireArmed: false`, claimed override (the Operator approved a request
from that agent; its answer belongs in that chat). Busy → waits; 12 hours → gives up, shown.

**The asker's machine.** The decision push gains `mode`, `delivery`, `deliveryDetail`,
`targetLabel`, `answer`; the hub pushes again whenever that set changes (a signature on the
row). An older peer answers "already decided", which the hub already treats as settled.

## The approval switch (the Operator's decision of 2026-12-25)

"What is deliberately not here" above ruled out automatic delivery; two critics had argued that
free text to an agent with a shell cannot be bounded by a rule. The Operator overrode that after
using the feature: with a message log he can watch, having to approve every brief brings the
babysitting back, and he can switch it off again. So automatic delivery exists, as ONE switch,
off by default, with the bounds that can be enforced in code: both agents in the arch's scope,
a cap per asking agent per hour (default 6), no return leg of an automatic brief within the hour,
and every "re-confirm" case unchanged. The critics' point stands as a known limit: the bounds
limit how much and between whom, not what a brief asks for.

It runs on the engine tick (the same poll that delivers waiting briefs), a few pending tasks
per tick. The decision is recorded as `auto@<hub>`, which is how the log tells it from the
Operator's own approval. A task the switch does not let through keeps a note with the reason.
