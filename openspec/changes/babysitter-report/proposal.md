# The Babysitter, step 1: look and report

## Why

Repo agents stop while the Operator is away: a goal loop asks for a human, errors, or hits its
turn limit; a plain long turn simply finishes; a deploy cuts a running turn. Nothing reports it,
so an agent can sit asleep for hours (the Operator's example: 4 hours of work, 8 hours asleep).

The Operator chose the Babysitter because it is an add-on: it sits beside the harness as it is,
leaves repo agents, loops and the arch exactly as they are, and can be removed again. He
rejected event wake-ups (they can be lost and they interrupt the arch), so it polls.

## What Changes

- A **Babysitter sweep** on every harness: on a timer (default every 5 minutes) it reads each
  local repo agent's loop state, whether a turn is running, and the last turns of its
  conversation with their times, and sorts the agent by rule into one state.
- The **hub** adds one read per fleet machine (`GET /api/arch/peer/babysit`) and shows one
  report for the whole fleet. A machine that does not answer is "Machine dark"; one that runs
  an older build is reported from its describe only.
- A **Babysitter tab** in the Management dashboard: who is working, who is asleep, why, for how
  long, the last turns, and how the verdict was reached. Run now, on/off, interval.
- A read-only arch tool **`read_babysitter`**, so the Operator can tell an arch conversation to
  act on a row. The Babysitter never wakes the arch.
- It **never sends anything to a repo agent** and makes **no model call**.

## Not in this change

A message to the Operator's phone, answering from the tab, a model reading of the last words,
and any action (nudge, next task). Each is a later add-on over the report.

## Impact

New `Services/Babysitter/`, `Controllers/BabysitterController.cs`, one peer route, one arch
tool, one Management tab (`events-app/manage/` rebuilt). No existing behaviour changes.
