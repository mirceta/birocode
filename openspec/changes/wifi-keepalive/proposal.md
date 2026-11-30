# Wi-Fi keep-alive: the harness keeps its computer on the network it needs

## Why

Fleet task a3b00032 (the Operator, 2026-11-22): the hub computer (DESKTOP-POAPPP3, Windows 11)
randomly drops off the Wi-Fi network "mirkoshome", which it needs for everything — the fleet,
the proxy for the living room, the dashboard. A loop must put it back, and that loop must be
under control in Management → Settings, not a hidden script.

## What the code says (verified)

- Per-machine settings in Management → Settings follow one shape (openspec fleet-proxy): a
  card component, a controller under `api/`, a store with a JSON file under the data dir,
  and the state riding the peer describe so the hub sees it. Nothing syncs settings from the
  hub to peers; every machine owns its own.
- Loops live in the harness process as hosted services that yield before their first pass
  (`TaskVerificationPoller`, `RecurringScheduler`); external commands run through
  `ProcessProbe.Run` (bounded, no shell, never throws).
- `list_machines` and the Status tab's machine row read the same describe (`PeerInfo`), where
  a new field with a default stays null on an older peer.
- This box (razvoj2016) is a Hyper-V VM with Ethernet only: `netsh wlan` does not exist here
  ("The following command was not found"). So the feature needs an explicit `unsupported`
  state, and the live reconnect test happens on the hub.

## What changes

- **Settings → Network keep-alive** (per machine, OFF by default): enable; required SSID;
  Windows profile name (blank = the SSID); check interval (30 s); first / max retry wait
  (5 s → 60 s, doubling); optional adapter reset after N failed reconnects (+ adapter name);
  optional reachability check (ping a host / IP, GET a URL, blank = the default gateway).
  Status: phase pill (Wi-Fi ok / reconnecting / down / off / no Wi-Fi), current SSID + signal,
  connected since, last drop, last reconnect attempt + result, drops in 24 h, next attempt;
  Check now / Reconnect now; the event log; a permissions note that says what works without
  elevation.
- **The loop** (`WifiKeepAliveService`): every interval `netsh wlan show interfaces`; off the
  SSID (or on it with nothing answering) → `netsh wlan connect name=<profile>`, a short settle,
  judged by the next reading; a failure doubles the wait (min → max); past the max it is
  `down` and keeps trying at the max; after N failures the adapter toggle, only when enabled
  AND the harness is elevated (else skipped and logged). Never hot. Every action in the
  journal (`network-keepalive-log.json`), the harness log and the event feed.
- **Surface**: `wifi` on the peer describe, the Fleet status machines (Status tab column
  "wi-fi": ok / reconnecting / down / off / no wifi / n/a / ?) and `list_machines`
  (`wifi: { state, ssid, requiredSsid, dropsLast24h, detail }`).
- **Permissions**: `netsh wlan connect name=<profile>` needs no elevation for a saved profile;
  `netsh interface set interface … admin=disable/enable` needs administrator — the card says
  which of the two this harness can do.

## Impact

Backend: `Services/Network/` (parser, settings, machine, journal, ops, service, module),
`NetworkController`, one field on `PeerInfo` / describe / fleet status / `list_machines`.
Client: `NetworkKeepAliveSettings.jsx` in the Settings tab, the Wi-Fi fact in `statusBadges`.
