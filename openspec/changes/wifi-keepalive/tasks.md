## 1. Build

- [x] 1.1 `WlanStatus.Parse` (connected / disconnected / no interface / no WLAN service / localised Windows).
- [x] 1.2 `KeepAliveMachine` (Step / AfterAttempt / StillDownAfterAttempt), `KeepAliveState`, phases and actions.
- [x] 1.3 `KeepAliveSettings` (`network-keepalive.json`, off by default, bounds), `KeepAliveJournal` (`network-keepalive-log.json`).
- [x] 1.4 `IWlanOps` + `NetshWlanOps` (show / connect / adapter reset / ping or HTTP probe / elevation).
- [x] 1.5 `WifiKeepAliveService` (hosted loop, wake on save, reconnect now, view + describe), `NetworkModuleExtensions`, `NetworkController` (`GET`/`PUT /api/network/keepalive`, `POST …/reconnect`, `POST …/check`).
- [x] 1.6 Fleet: `PeerDescribe().wifi`, `FleetClient.PeerWifi`, `FleetStatus()` self + peers, `list_machines` `wifi`, the tool's description.
- [x] 1.7 Client: `NetworkKeepAliveSettings` card in Management → Settings, `machineFacts` `wi-fi` cell, i18n (en, tr), styles.

## 2. Verify

- [x] 2.1 xunit `WifiKeepAliveTests` (20): parser, decision table incl. backoff 5→60 and down, adapter reset once per streak, forced reconnect, drops over 24 h, settings bounds + persistence, the loop over a fake netsh (reconnect + log, connect that does not come back, reset skipped when not elevated, this VM's unsupported output, disabled runs nothing).
- [x] 2.2 node: `statusBadges.test.mjs` wi-fi cell.
- [x] 2.3 UI shot: the Settings card (off → enabled for "mirkoshome", reconnecting state, the log) and the Status tab's wi-fi cell per machine (`shot-wifi-keepalive.mjs`).
- [ ] 2.4 Live: this box has no Wi-Fi (wired VM, no WLAN service) — the Operator verifies on the hub after deploy by enabling it for "mirkoshome".

## 3. Ship

- [ ] 3.1 PR with screenshots + design note; merge + deploy on the Operator's word.
