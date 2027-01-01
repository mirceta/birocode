## Why
A message spoken or typed into Glasses Desk sometimes went to the wrong place or nowhere, and then it was gone: nothing on the phone recorded what was said or where it was sent.

## What Changes
- A **Messages** tab: every message written or spoken into the message bar is kept on the phone (a file of the app, the last 400), from the moment it is heard, with the target it was aimed at and what became of it (sent, queued, not sent and why, discarded, nothing heard).
- Each entry can be sent again to its own target, sent to whatever is picked now, or copied.
- One send path (`Tv.deliver`) for agents, the arch agent and goal conversations, which writes the outcome into the entry.

## Impact
- `glasses-app` only (`Hist.java`, `Tv.java`, `MainActivity.java`). Nothing on the harness.
