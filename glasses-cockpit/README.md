# Glasses cockpit

The XREAL One Pro glasses on the Honor Magic V2, driven from this PC over Wi-Fi ADB.
Local app **Glasses**, port 5332 (loopback), registered on the Local tab of the birocode agent.

- Start: `wscript launch-detached.vbs` (detached, survives the shell). Run: `node serve.mjs`.
- Tests: `node --test` in this folder (pure parsers, the set-up sequences, the Harness desk helpers).
- **Harness desk** tab: the harness on two screens. `desk-lib.mjs` (pure: route home network / Tailscale, the guest-list answer, the two pages, the preflight table), sequence `desk` in `glasses-setup.mjs`, routes `./api/desk` and `./api/desk/open`. Chrome is checked and steered through its debugging socket over ADB (port 9333 here).
- Data outside the repo: `%APPDATA%\ClaudeWeb\glasses-cockpit\` (`log.json`, `setup.json`, proof captures).
- Anything that acts on the phone needs the header `x-cockpit: 1`.

Moved here on 2026-12-26 from the machine-cockpit repo (`glasses-cockpit/` at commit 9865864,
where its history up to then lives), on the Operator's word: the next work is on the harness
side — harness pages in the glasses' two screens. The plan is in `understanding-app/`.

Guardrails carried over: never press Steady mode (it blanked the glasses); never type or store
PINs, pairing codes or passwords; nothing on the phone is wiped; a replug is the Operator's.
