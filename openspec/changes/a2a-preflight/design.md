# Design

## Shape

- `FleetPreflight` (pure, `Services/Arch`): `Check(Id, Ok, Detail, Ms)`, the check ids, the hard
  set `{answers, credential, protocol, pull, push}`, `Verdict(checks)` → `(open|partly|blocked, why)`
  where `why` is the first failed check (hard first), `PushCheck(ok, status, detail, ms)` reads the
  dry-run decision's outcome: `error` + "no request" = pass, `not-accepting` = fail with the reason,
  anything else = fail with status and detail. Unknown (`Ok == null`) is never a failure.
- `ArchAgentService.Preflight.cs`: `PreflightView(refresh)` builds the self row and one row per
  collector source (describe via `FleetClient.Refresh` or `Snapshot`, then the pull and the dry-run
  push, each timed), with the agents of that machine that are in this hub's scope; `PreflightPing`
  sends `"[preflight ping from {hub}, {time}] … Reply with exactly this one line … PONG {nonce}"`
  via `SendTask(sourceId?, repoId, text, null, requireArmed:false, overrideClaimed:false)` and keeps
  the ping in memory (last 20); `PreflightPingStatus(nonce)` reads `IRecurringPort.LastReply` since
  the ping started and marks it replied when the reply holds the nonce.
- Client: `preflightModel.js` (CHECKS, marks and tones, `summarize`, `pingState`) + test,
  `Preflight.jsx`, the view switch `data-rq-view="preflight"` in `AgentRequests.jsx`, i18n `pf.*`,
  CSS `.pf__*`. DOM hooks: `[data-pf-table]`, `[data-pf-row=sourceId]`, `[data-pf-check=sourceId:id]`,
  `[data-pf-ping=sourceId]`, `[data-pf-ping-pick=sourceId]`, `[data-pf-ping-row=nonce]`.

## Choices

- **Hub × peer, not N × N.** A peer's own view of its peers is that peer's preflight; this view
  answers "can this hub send to and read from each machine", which is the only question a brief
  from here raises.
- **A dry run instead of a real decision.** Pushing a decision with an unknown id exercises the
  whole push path and changes nothing; "no request" is the pass.
- **The ping is a real turn** and so goes through the gate and appears in the Message log as an
  arch task; it is the one thing on the view that costs anything, and it says so.
- **Two twins on one box** prove every leg except the physical network: both ends are this build,
  each with its own data, credential and port; the fleet client dials 127.0.0.1 exactly as it
  would dial a LAN address.
