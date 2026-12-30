# Glasses own screen: the app shows the pages itself

## Why
On the glasses the harness was shown by Chrome and driven through the remote-command chain: the phone posts a command
to the hub's list, a page in Chrome picks it up, and for another machine's agent that page leaves with a hand-over code.
Four parts with hidden state and no feedback. Over 28–30 December 2026 this produced commands that piled up and ran
later, hidden tabs taking commands, switches that stalled without a word, and fixes that could not reach the other
machines because each serves its own page code. Opening the same address by hand in a new tab always worked.

## What changes
- The Android app (Glasses Desk) gets its own full-screen activity on the glasses' display (`ScreenActivity`): one page
  per machine, kept loaded (five at most). Showing an agent is loading that machine's address; when the machine's page
  is already loaded it is told to switch in place.
- The first visit to another machine is signed in through the hub's existing hand-over code, obtained by the app.
- The page is laid out at the width chosen on the Display doctor and in the full (advanced) look, set in the page itself.
- The mouse goes straight into the app's own pages; no debugging hold and no accessibility service are needed.
- Dashboard views and the PC desktop are pages of the same screen. The State tab, the Surfing doctor and the Complete
  reset know the mode. A switch on the State tab turns it on; Chrome remains the default and the fallback.

## Impact
- `glasses-app/` only (ScreenActivity, MainActivity, Tv, Mouse, State, Surf, manifest). No harness change.
- Makes most of `screen-wish` unnecessary on the glasses: there is nothing to locate and nothing queued.
