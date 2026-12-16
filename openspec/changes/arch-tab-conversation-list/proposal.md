# The Arch tab lists its conversations on the left — with Active / All / Archived

## Why

The Operator (2026-12-16): the Subagents tab reads well — conversations on the
left, the selected one on the right — and the Arch tab should work the same
way. Today the Arch tab shows only the default conversation; a second arch
conversation is started from a "＋" button in the toolbar and then lives in
Subagents among the goal conversations, where it does not belong. And a
conversation the Operator is done with cannot be put away: it can only be
removed.

## What Changes

- **Arch tab = list + conversation.** A vertical selector on the left (the
  default "Arch agent" first, then every plain conversation), the selected
  conversation on the right in the unchanged Arch conversation view. Same
  layout and row design as Subagents.
- **Active | All · n more | Archived**, as in Subagents. Active = the default
  conversation, anything mid-turn or armed, and anything with a turn (or its
  creation) in the last hour. The choice is remembered per browser.
- **Archive / unarchive a plain conversation** from its row. Archiving only
  hides it from Active and All; the record and transcript are kept. A new turn
  in an archived conversation brings it back. The default conversation never
  archives; a conversation that is mid-turn or runs a goal refuses.
- **"＋ New" moves into the Arch tab's list.** The toolbar's "＋" is removed.
- **Subagents lists goal conversations only.** Plain conversations leave it
  for the Arch tab; the two lists never overlap. Old `arch:<id>` tab keys route
  to whichever tab lists that conversation.
- Backend: `Archived`, `ArchivedAt`, `LastActiveAt` on a conversation
  (additive in `arch.json`); `POST /api/arch/conversations/{id}/archive` and
  `/unarchive`; the list reports the three fields.

## Impact

- `ArchStateStore`, `ArchAgentService`, `ArchController` (additive).
- `ArchConversationsPanel.jsx` + `archConversations.js` (new), `ManageApp.jsx`,
  `subagentOwner.js`, `subagents.css`; the Management bundle is rebuilt.
- Supersedes one sentence of `arch-subagents-tab`: Subagents no longer lists
  "every non-default conversation", only the goal conversations.
