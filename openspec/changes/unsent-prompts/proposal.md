## Why
A prompt that cannot be run right now (no fitting repo agent, the wrong environment, something else in the way) had nowhere to wait. The Ideas tab was meant for that but gave no way to see who could take an idea or to hand it over, so ideas slipped.

## What Changes
- The Management dashboard's **Ideas** tab becomes **Unsent prompts** (same store: every idea is a prompt).
- Each card has the prompt and a **Needs** section: what it needs to be run (which agent, which environment, what it builds on).
- Each card can be handed to any repo agent of the fleet: a word narrows the agent list, then **Send** (a prompt in its conversation) or **Keep in its stash**.
- A prompt can be sent inside a **wrapper**: built-in ones (new feature branch first, stay on the branch, plan first) and the Operator's own prompt presets.
- A prompt that was handed over moves to a **History** with where and when it went; from there it can be sent again, put back among the unsent, or deleted.
- **Removed**: the Task graph tab of the Management dashboard, and the Activate / Send to graph / Elaborate buttons (this tab no longer has them). The Kanban tab and the studio's Ideas panel are untouched.
- Server: an idea gains `needs` and `sends`; `POST/DELETE /api/notes/{id}/sent`; the relay lets a prompt be kept in a peer agent's stash.

## Impact
- `client/src/manage/UnsentPrompts.jsx`, `unsentModel.js`, `ManageApp.jsx`; `NotesService`, `NotesController`, `RemoteRelay`; Glasses Desk's list of dashboard tabs.
- An older harness syncing the ideas store drops the two new fields of an idea it rewrites.
