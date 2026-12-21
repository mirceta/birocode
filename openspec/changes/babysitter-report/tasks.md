## 1. Build

- [x] 1.1 Pure rules: facts of one agent -> state, note, asleep-since, reasons (`BabysitterRules`).
- [x] 1.2 Local facts: docked or managed repos, loop, run slot, last turns (`BabysitterService`).
- [x] 1.3 Store and timer: `babysitter.json` (settings + last report), a background tick.
- [x] 1.4 Fleet: peer route `GET /api/arch/peer/babysit`, hub aggregation, dark and older-build rows.
- [x] 1.5 API: `GET /api/babysitter`, `POST /api/babysitter/run`, `PUT /api/babysitter/settings`.
- [x] 1.6 Arch tool `read_babysitter` (read-only, no turn texts).
- [x] 1.7 Management tab "Babysitter"; `build` and `build:manage`.

## 2. Verify

- [x] 2.1 Unit tests for the rules and the report (`BabysitterTests`, 16; `babysitterModel.test.mjs`, 6).
- [x] 2.2 `dotnet test` for the touched suites; `openspec validate --strict`.
- [x] 2.3 Headless on an isolated harness (:5200, copy of the live repo list, loops switched off): 22 local agents read, first pass 5 s (cold conversation cache), later passes 5 ms; the tab renders rows, detail, idle toggle, interval.
- [ ] 2.4 Fleet rows against a real peer (no peer was reachable from the isolated preview).
- [ ] 2.5 Deploy; then the tab on the live dashboard.
