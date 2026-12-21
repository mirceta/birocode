# Design

## Each harness judges its own agents; the hub only collects

A harness has every fact about its own agents on disk or in memory: the loop store
(`LoopConfigStore`), the run slot (`RunSessionService`), the saved conversation
(`SessionService.GetMessages`, cached by file length and write time). So the sweep runs
locally and the hub asks each peer once per pass for its finished rows. This costs one request
per machine instead of two per agent, and avoids `read_transcript`, which is scoped to agents
the arch manages, refuses claimed repos, and writes an audit line per read.

Consequence: the peer route exposes the last turns (trimmed) of every docked agent to the hub.
It sits behind the same peer credential as the describe. The arch tool returns the rows
without the turn texts; the arch keeps reading conversations through `read_transcript` under
its own rules.

## Who is an agent

A registered repo that holds a dock tab or is in the arch's scope. No git is read.

## The rules (first match wins)

| # | State | Rule |
|---|-------|------|
| 1 | working | a turn is running |
| 2 | question | driven loop, status `escalate` |
| 3 | error | driven loop, status `error` |
| 4 | capped | driven loop, status `capped` |
| 5 | waiting-send | driven loop active in `suggest` mode with a pending prompt |
| 6 | working | driven loop active, last activity under 10 minutes ago (between turns) |
| 7 | stuck | driven loop active, no turn running, last activity 10+ minutes ago |
| 8 | stuck | no active loop, the last message is a prompt with no reply, 10+ minutes old |
| 9 | finished | the last message is the agent's (loop `done`, stopped, or no loop) |
| 10 | idle | no conversation, or finished more than 24 hours ago |

A suggestion-kind loop is a standing helper, not a driver, and counts as "no loop".
"Asleep since" is the time of the last activity (last message or last loop send), which
survives a restart; the sweep's first sighting is the fallback when no time is known.
`idle` is not counted as asleep.

A short "what is going on" note is derived by rule too: mid-task, the loop's question, turns
used at the limit, or "ends with a question" when a finished agent's last words end in `?`.

## Timer, store, removal

A `BackgroundService` ticks every 30 s and runs a pass when the interval has elapsed and the
Babysitter is on. Settings and the last report live in `%APPDATA%\ClaudeWeb\babysitter.json`.
Removal is one line in `EmbeddedApi.cs` plus deleting the folder, the controller and the tab.

## Left out on purpose

No model reading yet: the Policeman's reader is bound to Kanban cards, and a generic reader
is its own small change.
