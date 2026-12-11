# Goal conversation: the busy banner must never cover the composer (fleet task 850304ab, urgent)

## Why

In a running goal conversation (Management → Subagents → goal eb821d31), the Operator could not write to the goal.
The "busy: goal … — <goal text>" banner printed the whole goal text (1578 characters), grew to 213 px, and pushed the
composer off the bottom of the pane.

The underlying layout bug was shared by every view of the arch chat. `.arch` stacked the arm bar above `.arch__cols`,
and `.arch__cols` was sized at 100% of `.arch`. Everything above the conversation therefore pushed the composer out,
and the Subagents and Management panes clipped it.

## What changes

- **`.arch` is a flex column.** The arm bar and banners take their natural height and `.arch__cols` gets the rest. The
  conversation keeps at least 240 px; below that the whole view scrolls instead of clipping the composer. This fixes
  the Subagents goal chat, the Management Arch tab and the studio Arch tab alike.
- **The busy banner is one line:** `busy: goal <id> — <goal text, truncated>` · turns · poll.
  - **queued (n)** shows when Operator messages are waiting for the goal's next poll, using the existing queue path:
    `POST /arch/goals/{id}/message` and the goal's `queued` count.
  - **more** opens the full goal text in a panel capped at 30 vh that scrolls.
- **Unchanged:** while RUNNING the composer queues ("Queue for the goal"); while held (NEEDS_HUMAN) it sends at once.

## Impact

Client only: `pages/Arch.jsx` (the banner) and `pages/arch.css` (the column layout and the banner), plus the
committed manage bundle. The repo-agent chat and the dock were checked: they have no banner above their input.
