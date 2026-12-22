## 1. Build

- [x] 1.1 `RecurringSection.jsx`: the Recurring tab's cards as table rows; editor, actions and history in the opened row.
- [x] 1.2 Babysitter tab: the section below the running agents, the shared agent button, the draggable split (`bs.split`).
- [x] 1.3 Remove the Recurring tab; `tab=recurring` lands on Babysitter; attention count on the Babysitter label.
- [x] 1.4 Machine-level rows (dark, unreadable) are not table rows and not counted (`agentRows`).
- [x] 1.5 Rebuild both bundles.

## 2. Verify

- [x] 2.1 `npm test`.
- [x] 2.2 Headless on the isolated preview with a copy of the five live cards: rows, opened editor, split drag and reload, old deep link.
- [ ] 2.3 On the live dashboard: a scheduled (non-tracking) card, and a card whose agent is on another machine.
