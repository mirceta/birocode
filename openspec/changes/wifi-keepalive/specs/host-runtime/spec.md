## ADDED Requirements

### Requirement: A per-machine Wi-Fi keep-alive loop, off by default, configured in Settings
The harness SHALL host a Wi-Fi keep-alive loop that, when enabled, reads the wireless interface
(`netsh wlan show interfaces`) every configured interval and, whenever the machine is not
connected to the required SSID — disconnected, on another network, or (when the reachability
check is on) connected with the probe failing — runs `netsh wlan connect name=<profile>` (the
profile defaulting to the SSID), judges the result on the next reading, and on failure waits
an exponentially growing backoff (min → doubling → max) before the next try, marking the loop
`down` once the maximum backoff is reached while still retrying. After N consecutive failed
reconnects it SHALL toggle the adapter off and on only when the Operator enabled that and the
harness runs elevated; otherwise it SHALL log the reset as skipped. The loop SHALL never retry
before its backoff is due except on the Operator's "reconnect now". It SHALL be OFF by default
on every machine, be configured only in Management → Settings → "Network keep-alive" (enable,
SSID, profile, interval, backoff, adapter reset, reachability target), persist its settings and
its event log per machine in the data dir, and record one drop per outage.

#### Scenario: Dropped off the network
- **WHEN** the keep-alive is enabled for "mirkoshome" and a reading shows the interface disconnected
- **THEN** the loop records a drop, runs `netsh wlan connect name=mirkoshome`, logs it, and the next reading on "mirkoshome" marks it ok with "reconnected"

#### Scenario: Reconnects keep failing
- **WHEN** every `netsh wlan connect` fails or the network does not come back
- **THEN** the tries are spaced 5, 10, 20, 40, 60, 60 … seconds apart, the state becomes down at the maximum, one drop is counted, and with the adapter reset enabled on an elevated harness the adapter is toggled after the configured number of failures

#### Scenario: No Wi-Fi on this machine
- **WHEN** `netsh wlan` is not available (no WLAN service, a wired VM) or there is no wireless interface
- **THEN** the loop reports unsupported, runs no reconnect, and the card says so

### Requirement: The keep-alive state is visible in Settings, on the Status tab and to the arch
The Settings card SHALL show the live state: phase (ok · reconnecting · down · off · no Wi-Fi),
current SSID and signal, connected since, last drop, last reconnect attempt and its result,
drops over 24 h, the reachability result, the last check, an event log, and "Reconnect now"
and "Check now"; and it SHALL state what works without elevation (reconnect) and what needs
an administrator harness (adapter reset). Each machine's peer describe SHALL carry
`wifi { state, enabled, ssid, requiredSsid, since, lastDropAt, dropsLast24h, detail }`; the
Status tab's machine facts SHALL show a `wi-fi` cell (ok · reconnecting · down · off · no wifi;
"n/a" for a build that predates it; "?" when unreachable); and `list_machines` SHALL report
`wifi` per machine with `state: unknown` for an older build.

#### Scenario: The hub watches the fleet
- **WHEN** the hub's Status tab lists a machine whose describe says `wifi.state = reconnecting`
- **THEN** its facts row shows "reconnecting" in the wi-fi cell with the required network, the drop count and the last result in the title, and `list_machines` names `wifi.state = reconnecting` for it

#### Scenario: Reconnect now
- **WHEN** the Operator presses "Reconnect now" while a backoff is pending
- **THEN** the reconnect runs immediately and is logged as requested by the operator
