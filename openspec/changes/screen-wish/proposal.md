# Screen wish: one wish, checked until true

## Why
Even with stale commands skipped and the list emptied on reset (`screen-state`), switching stays open-loop: the phone
guesses which machine the screen is on, posts a command there, and calls that "sent". A wrong guess leaves a command on
a machine nobody listens on; nothing tells the phone whether the screen shows what was asked.

## What changes
- The phone states one wish per screen ("glasses should show agent X on machine M" / a dashboard view / the PC desktop).
  A new wish replaces the old one.
- The hub keeps the wish and runs a loop that compares it with what the screen reports (its heartbeat, read at home and
  through the relay on peers), sends the one corrective command to the machine the screen is really on, retries, and
  gives up after 20 s with a reason.
- The phone reads the verdict (`showing`, `on its way`, `failed: reason`) and shows it; its own guessing and waiting code
  is removed.
- One page per name: the newest page named "glasses" wins, older ones stand down.

## Impact
- New `ScreenWish` store + background loop and `PUT/GET /api/remote/wish` in `ClaudeWeb.App`; `desk-mirror` page reports
  in as a screen; `glasses-app` TV tab and State tab read the verdict. Needs one hub deploy with a restart.
- Not in scope: speed of a cross-machine switch (the "several panes" idea).
