## 1. Build

- [x] 1.1 `BabysitterHistory`: pure pairing and clipping of ledger runs, the local rows, the fleet read in parallel.
- [x] 1.2 Routes `GET /api/babysitter/history` and `GET /api/arch/peer/babysit/history`; `FleetClient.BabysitHistory`.
- [x] 1.3 Tab: Active / History switch, window select, timeline cells, time axis, worked time; model functions.
- [x] 1.4 Both bundles rebuilt.

## 2. Verify

- [x] 2.1 `dotnet test` (2 new history tests), `npm test` (2 new model tests).
- [x] 2.2 Headless on the isolated preview with a copy of the live run ledger: same row order in both modes, black on white, 24 h and 7 days, back to Active.
- [ ] 2.3 Deploy; the timeline on the live dashboard, including an agent that is running now.
- [ ] 2.4 Rows of an agent on another machine (needs that machine on this build).
