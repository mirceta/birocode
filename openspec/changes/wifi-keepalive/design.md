## Design

**D1 — pure decisions, thin hands.** `KeepAliveMachine.Step(state, settings, observation, now,
force)` returns the next state and ONE action (none · reconnect · reset adapter);
`AfterAttempt` records what the action did. The service owns the clock, `netsh`, the journal
and the feed. Every rule the brief names — connected / wrong SSID / disconnected / reconnect
success / failure / backoff / adapter reset — is a table test with no process and no timer.

**D2 — a connect is judged by the next reading.** `netsh wlan connect` returns before the
association finishes, so a successful command does not flip the phase; it schedules one short
settle (the minimum backoff) and the next observation decides. If the network is still not
back, THAT counts as the failed attempt (`StillDownAfterAttempt`) and the backoff doubles:
5 → 10 → 20 → 40 → 60 → 60 … (the defaults), `down` once the maximum is reached and still
retrying at that pace. A tick before `NextAttemptAt` observes only. "Reconnect now" forces.

**D3 — one drop per outage.** The drop timestamp is recorded on the transition out of `ok`
(or on the first unhealthy reading), never on each failed retry; "drops over 24 h" counts those.

**D4 — the parser trusts the SSID line.** Windows localises both labels and values of
`netsh wlan show interfaces`; `SSID` is the one label it never translates. An SSID present
means connected, none means not; English `State`, `Signal`, `Profile`, `Name` refine it.
"The following command was not found: wlan …" (no WLAN service, this VM) → `Unsupported`;
"There is 0 interface" → `NoInterface`. Both are honest phases, not `down`.

**D5 — reachability is optional and only judged on the required SSID.** A probe runs only when
the box is on the right network; a failed probe is a drop like any other and triggers the same
reconnect. Blank target = the default gateway (ping); an http(s) URL is fetched.

**D6 — per machine, by design.** Like every dashboard setting here, the keep-alive is this
harness's own (`network-keepalive.json`, `network-keepalive-log.json` in the data dir). The hub
sees each machine's state through the describe the hub already pulls; nothing is pushed. The
same card exists on every harness; the Operator enables it where it matters (the hub, for
"mirkoshome").

**D7 — elevation is stated, never assumed.** `WindowsPrincipal.IsInRole(Administrator)` at
start; the card and `GET /api/network/keepalive` say what works: reconnect needs no elevation
for a saved profile, the adapter reset does, and when not elevated the reset is logged as skipped
and counted as a failed attempt (so the backoff keeps the loop calm).

**D8 — the fleet word.** `PeerWifi` rides the describe as a nullable field (older peers → null →
"n/a"); `machineFacts` gets a `wi-fi` cell between `gate` and `may send`; `list_machines` adds
`wifi { state, ssid, requiredSsid, dropsLast24h, detail }` with `state: unknown` for an older
build. No new arch tool: the posture belongs with the machine.

**Live test on this box.** razvoj2016 is a wired Hyper-V VM without the WLAN service, so the
live reconnect test could not run here; the loop over a fake `netsh` is exercised in xunit
(including this VM's own "command not found" output), and the Operator verifies on the hub
after deploy by enabling it for "mirkoshome".
