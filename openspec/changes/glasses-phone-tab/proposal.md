## Why
Quick work and a glance at the agents need only their chat and state. That should not need the glasses.

## What Changes
- Glasses Desk gets a **Phone** tab with three sub-tabs: **Babysitter** (the agents at work, on the phone), **Chat** (the chat of the agent tapped there) and **Claude** (this app's own agent; it was a top-level tab).
- The harness's one-agent chat page (`/remote?chat=<repoId>`) takes `&source=<machine>`: another machine's agent is read and written through this harness's relay, so that machine's harness may be older. No live stream through the relay: its latest messages are re-read every few seconds.

## Impact
- `glasses-app` (`Ph.java`, `MainActivity`), `client/src/pages/RemoteChat.jsx`, `Remote.jsx`. No server change.
