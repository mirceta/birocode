## 1. Server

- [x] 1.1 `AgentRequestStore`: `TrailEvent`, `Set`/`Add`/`Note` on every row write, `TrailOf`, `Trail`, persisted beside the rows (cap 5000).
- [x] 1.2 `RequestTrail` (pure): `Build`, `BuildAll`, the way of every step, proof rows from the send audit, derived fallback.
- [x] 1.3 `ArchAgentService.RequestTrailView` / `AuditView`; `GET /api/arch/requests/audit`, `GET /api/arch/requests/{id}/trail`.
- [x] 1.4 `RequestTrailTests` (6): events + reload, local ways, fleet ways + switch + pushed, the asker side of a pushed decision, derived trail, withdrawn + expired.

## 2. Client

- [x] 2.1 `auditModel.js` + test; `AuditTrail.jsx` (tiles, filter, one block per request, steps table); `TrailSteps` in the Message log's row detail.
- [x] 2.2 Third view "Audit" in `AgentRequests.jsx`; i18n en + tr (`rq.view.audit`, `au.*`); CSS `.au__*`; Management bundle rebuilt.

## 3. Proof

- [x] 3.1 `e2e-a2a-cases.mjs`: place `audit` (the view narrowed to the request), a closing audit step per scenario with the trail's lines and a check that every step has a who and a way; `scenarios.js` knows the place.
- [x] 3.2 Ten scenarios rerun on an isolated twin, 10/10, screenshots regenerated; the Scenarios tab updated.
- [x] 3.3 `dotnet test`, `npm test`, `openspec validate --strict` (1225 / 450 pass, change valid); deployed live on this machine with swap.ps1.
