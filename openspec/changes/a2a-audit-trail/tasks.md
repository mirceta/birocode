## 1. Server

- [x] 1.1 `AgentRequestStore`: `TrailEvent`, `Set`/`Add`/`Note` on every row write, `TrailOf`, `Trail`, persisted beside the rows (cap 5000).
- [x] 1.2 `RequestTrail` (pure): `Build`, `BuildAll`, the way of every step, proof rows from the send audit, derived fallback.
- [x] 1.3 `ArchAgentService.RequestTrailView` / `AuditView`; `GET /api/arch/requests/audit`, `GET /api/arch/requests/{id}/trail`.
- [x] 1.4 `RequestTrailTests` (6): events + reload, local ways, fleet ways + switch + pushed, the asker side of a pushed decision, derived trail, withdrawn + expired.

## 2. Client

- [x] 2.1 `auditModel.js` + test; `TrailSteps.jsx` (the steps table) under an opened Message log row, with the derived note.
- [x] 2.2 The Message log's filter takes a request id; two way tiles (over the fleet, by the switch); i18n en + tr (`au.*`); CSS `.au__*`; Management bundle rebuilt. (The separate Audit view of the first cut was folded in on the Operator's question.)

## 3. Proof

- [x] 3.1 `e2e-a2a-cases.mjs`: place `audit` (the log narrowed to the request, its row opened), a closing audit step per scenario with the trail's lines and a check that every step has a who and a way; `scenarios.js` knows the place.
- [x] 3.2 Ten scenarios rerun on an isolated twin, 10/10, screenshots regenerated; the Scenarios tab updated.
- [x] 3.3 `dotnet test`, `npm test`, `openspec validate --strict` (1225 / 450 pass, change valid); deployed live on this machine with swap.ps1.
