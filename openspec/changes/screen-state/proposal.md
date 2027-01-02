# Screen state: see what the switching mechanism is doing, and reset it for real

## Why
Switching what the big screen (the glasses) shows is a blind mechanism: the phone drops a command into a harness's list
and nothing reports whether it ran. On 2026-12-29 this produced three faults the Operator could not tell apart from the
phone: commands sent while no page listened piled up and ran later in a row; a harness tab hidden behind the visible one
kept taking the commands; and the "Reset screen" button opened a fresh page that still ran dozens of old commands,
because nothing ever emptied the list.

## What changes
- A page skips a command that has waited longer than 45 s, and a hidden page neither announces itself nor takes commands.
- The harness can empty its list of waiting commands (`POST /api/remote/reset`), also through the fleet relay.
- The Android app (Glasses Desk) gets a **State** tab: which page calls itself "glasses" on which machine, what waits in
  the hub's list, what the app believes, its last switches, and a **Complete reset** that empties the lists, closes the
  browser in the glasses, opens one fresh page and proves exactly one page is listening.
- The reset, PC desktop and office call buttons leave the TV tab; that tab is surfing only.

## Impact
- `client/src/components/remote/` (useBigScreen, remoteDispatch), `ClaudeWeb.App` Remote controller, store and relay
  allow-list, `glasses-app/` (State tab, TV tab). Peers keep their own page code until upgraded.
- Follow-up: `screen-wish` replaces blind commands by one wish the hub checks until true.
