# Recurring tasks become a section of the Babysitter tab

## Why

The Operator never felt at home in the separate Recurring tab. The Babysitter tab is where he
watches agents; recurring work is "agents that have to do something all the time and must be
tracked", so it belongs there, below the agents that are running tasks.

## What Changes

- The **Recurring tab is removed** from the Management dashboard. A saved or deep-linked
  `tab=recurring` lands on the Babysitter tab.
- The Babysitter tab gets a lower **Recurring tasks** section: one table row per recurring card
  (task, agent, kind, what runs or the schedule, next, last run). Opening a row shows the card's
  editor, its actions (run now, stop, pause, resume, delete, open harness) and its run history —
  everything the tab offered. The two "add" buttons stay.
- The agent in a recurring row is the same button as in the running section (shared colours,
  mark, live dot; double-click opens the harness, with the card's app for a tracking card).
- A **bar between the two sections can be dragged** up or down (or moved with the arrow keys)
  to set how much room the running agents get; the choice is kept per browser.
- The count of recurring cards that need the Operator's eyes moves to the Babysitter tab's label.

## Not in this change

The server, the store and the arch's recurring tools are untouched; their descriptions still
say "the Recurring tab". The arch-authored "Recurring tasks" visualization is data in the
visualization store, not code, and is not deleted here.

## Impact

Client only: `RecurringTab.jsx` becomes `RecurringSection.jsx`; `BabysitterTab.jsx`,
`ManageApp.jsx`, `babysitter.css`. Both bundles rebuilt.
