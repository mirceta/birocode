# Tasks — arch-tab-conversation-list

## 1. Implementation

- [x] 1.1 `ArchStateStore`: `LastActiveAt`, `Archived`, `ArchivedAt` on a conversation; `SetConversationArchived`, `TouchConversation` (a turn stamps activity and unarchives)
- [x] 1.2 `ArchAgentService.SetConversationArchived` (refuses the default, a mid-turn or busy conversation, a goal conversation); `SendToArch` touches the conversation
- [x] 1.3 `ArchController`: `POST conversations/{id}/archive|unarchive`; the list and the conversation view report the three fields
- [x] 1.4 `archConversations.js` (pure): the two lists, tab routing, Active rule, filters and counts, sort, dot, badge
- [x] 1.5 `ArchConversationsPanel.jsx`: selector + the Arch view on the right, ＋ New, archive / unarchive, 5 s poll
- [x] 1.6 `ManageApp.jsx`: the Arch tab renders the panel; toolbar ＋ removed; old `arch:<id>` keys route by kind; Subagents count over goal conversations
- [x] 1.7 `archOwner.rowsOf`: goal conversations only

## 2. Verification

- [x] 2.1 `ArchConversationArchiveTests` (.NET): archive / unarchive persist, default and unknown refuse, a turn brings it back, old state files load
- [x] 2.2 `archConversations.test.mjs` in the client suite
- [x] 2.3 Lab on an isolated harness (`.claudeweb-preview/archconvlab`): 30 checks in a real browser, screenshots
- [ ] 2.4 Not covered by the lab: a row while a turn is running (no CLI turn is run there)
