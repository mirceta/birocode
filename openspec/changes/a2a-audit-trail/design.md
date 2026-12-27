# Design

## Append on write, derive the way on read

`AgentRequestStore` already funnels every row write through a handful of methods. Each now goes
through `Set(i, after, by)` / `Add(row, via)`, which call `Note(before, after)`: a field-by-field
diff that appends `TrailEvent(At, RequestId, What, Detail, By)`. The store stays the single
writer; no caller has to remember to log. The in-flight placeholder (`InFlightDetailPrefix`) is
recorded as `sending`, so the trail shows the send attempt itself, then its outcome.

The event says *what* and *who*; the *way* is a function of the row, so it lives in the pure
`RequestTrail` (Services/Arch), which knows the hub's label:

| step | way, read off the row |
|---|---|
| recorded | `SourceId` null → `request_arch` on this machine; else pulled from `Machine` over the fleet channel |
| approved / dismissed | `IsAuto` → the switch; `DecidedBy` ≠ this hub and the row is local → pushed by that hub; else the Operator's click on `DecidedBy`; withdrawn → the asker took it back |
| sending / delivery:* | `TargetSourceId` = self → a builder-lane turn in the target's dock here (local); else `POST /api/arch/peer/send` to the target's machine with `BriefAttemptId`; `TargetSourceId` null on a local row → as the hub reported it |
| answered | local target → its transcript here; else `GET /api/arch/peer/transcript` on its machine |
| relay:* / asker-told | asker local → a turn in its dock here; else `POST /api/arch/peer/send` to `Machine` |
| pushed | `POST /api/arch/peer/requests/decision` to `Machine` |

Proof rows come from the send audit (`AutopilotAuditLog`), matched by the request id inside the
brief / answer / notice envelope; their phase (`work` vs `fleet:<label>`) says which way the turn
went. They are the evidence that a turn started, independent of the store's own bookkeeping.

## Why not a separate audit file

The trail is useless without the rows (ids, labels, targets), and the rows are useless as an audit
without the trail. One file, one lock, one `Save()` — and a reload gives both or neither.

## Client

`auditModel.js` (pure: step tone, way kind read off the via sentence, filter, tiles) +
`AuditTrail.jsx` (the view, polling `/arch/requests/audit` every 8 s; `TrailSteps` is shared with
the Message log's row detail, which fetches `/arch/requests/{id}/trail` when a row is opened). The
view switch in `AgentRequests.jsx` gains `audit`; the pick is kept under `claudeweb_rq_view`.
