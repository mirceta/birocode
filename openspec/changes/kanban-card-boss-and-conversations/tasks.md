# Tasks — kanban-card-boss-and-conversations

## 1. Backend — model + store

- [x] 1.1 `Assignee` gains `Boss` (default false); `Node` gains `ArchConversationId` / `GoalId` and both in the custom `Equals`.
- [x] 1.2 `TaskGraphService.SetBoss(id, key, boss, now)` — at most one boss per card; `SetGoalAssociation(id, archConvId, goalId, now)`; `AssociateGoalIfUnset(...)` (never overwrites a human choice).

## 2. Backend — tools, endpoints, auto-association

- [x] 2.1 `list_tasks` surfaces `boss` per leg + the task's `boss` handle + `archConversationId` / `goalId`.
- [x] 2.2 Arch tools `set_boss` and `associate_task` (dispatch + `ToolsList`); `list_tasks` description extended.
- [x] 2.3 Controller: `POST nodes/{id}/legs/boss`, `POST` / `DELETE nodes/{id}/association`.
- [x] 2.4 `start_arch_goal` auto-associates each named card (`AssociateGoalIfUnset`).
- [x] 2.5 Role prompt: a sentence in the legs section; `RoleVersionMarker` v28 → v29; pinning tests updated.

## 3. Frontend

- [x] 3.1 `cardSections.legsOf` carries `boss`; the ★ Boss pill on the leg (face chip + effort legs); a per-leg boss toggle in the opened card.
- [x] 3.2 The associated arch + goal chips below the legs: name + state, double-click to open, set/change/clear; fetch `/api/arch/conversations` for names and the pickers.
- [x] 3.3 `arch:open-conversation` event + `openArchConversation` helper; Management App listener selects the conversation in the Arch tab.
- [x] 3.4 CSS: the yellow ★ Boss pill, the boss toggle, the association chips.

## 4. Tests + verify

- [x] 4.1 xunit `KanbanBossAndAssociationTests`: one boss per card, label-only, set/clear, association set/change/clear, auto-link never overwrites, survives reload. Tool-list count/name tests updated (+2 tools).
- [x] 4.2 node: `cardSections.legs` boss flag; `goalRefs` open-conversation helper.
- [x] 4.3 Backend suite green (1167+), client suite green (418+), both builds green.

## 5. Ship

- [ ] 5.1 PR on mirceta/birocode with screenshots; merge + deploy on the Operator's word.
