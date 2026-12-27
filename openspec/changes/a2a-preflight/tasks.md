## 1. Server

- [x] 1.1 `FleetPreflight` (pure): checks, hard set, `Verdict`, `PushCheck`.
- [x] 1.2 `ArchAgentService.Preflight.cs`: `PreflightView`, `PreflightPing`, `PreflightPingStatus`, `PingView`.
- [x] 1.3 Routes `GET requests/preflight`, `POST requests/preflight/ping`, `GET requests/preflight/ping/{nonce}`.
- [x] 1.4 `FleetPreflightTests` (4).

## 2. Client

- [x] 2.1 `preflightModel.js` + test; `Preflight.jsx`; third view on `AgentRequests.jsx`; i18n en + tr (`pf.*`); CSS; Management bundle rebuilt.

## 3. Proof

- [x] 3.1 `.claudeweb-preview/preflight.ps1` + `client/tests/ui/e2e-preflight.mjs`: two twins (hub, peer), a dead address, a wrong credential; the preflight asserted; a real ping over the fleet route; case `preflight` merged into `understanding-app/cases/cases.json`; the a2a runner keeps other runners' cases in `order`.
- [x] 3.2 Run green (9/9, four runs); the Scenarios tab shows it as case 12; `dotnet test` 1229, `npm test` 453, `openspec validate --strict` valid; deployed live on this machine 27 Dec 15:22.
