# Chat: an always-moving "agent is working" strip for the whole turn

## Why

While a Repo Agent's turn runs, the chat can sit perfectly still for a minute or more. The thinking dots
show only until the first event arrives, and the running step's spinner lives inside the transcript, so it
scrolls out of view and vanishes between tool calls. The Operator looking at the Agent tab cannot tell at a
glance whether the agent is still working or the connection has silently died.

## What changes

- **A pinned working strip above the composer**, shown for the whole time `streaming` is true and removed
  the moment the turn ends. It sits outside the scroll area, so it is visible wherever the transcript is
  scrolled and whether or not the tool-calls / operator-messages overlay is open.
- **Always moving:** a sliding shimmer line across the top plus a pulsing dot. Under
  `prefers-reduced-motion` the dot stops and the slide slows.
- **Informative, one line:** label ("Agent is working"), a live elapsed counter since the turn started
  (`12s`, then `1:05`), and the tool step running right now (name + summary) when there is one.
- The existing thinking dots and per-step spinners are unchanged.

## Impact

Client only: `components/chat/WorkingBar.jsx` (new), `chat.css`, `pages/Chat.jsx` (one render line),
`i18n/en.json` + `tr.json` (`chat.working`). The strip rides inside the composer (`ChatInput`), which is `position: fixed` on the page and static in the dock, so one placement works for both. Shown in Simple and Advanced mode alike: it is turn-status
feedback for whoever sent the prompt, not an authoring feature.
