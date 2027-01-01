## 1. Server
- [x] 1.1 `Note.Needs`, `Note.Sends`; add / update carry `needs` (null = unchanged)
- [x] 1.2 `POST /api/notes/{id}/sent`, `DELETE /api/notes/{id}/sent`
- [x] 1.3 Relay: `POST dock/<id>/stash` to a peer (a send)
- [x] 1.4 Tests (UnsentPromptsTests, RemoteRelayTests)
## 2. Dashboard
- [x] 2.1 Unsent prompts tab in place of Ideas; Task graph tab removed
- [x] 2.2 Card: prompt, Needs, edit, delete
- [x] 2.3 Hand over: agent filter, agent list, wrapper, Send, Keep in its stash
- [x] 2.4 History: where and when, Send again, Back to unsent, Delete
- [x] 2.5 Model tests (unsentModel.test.mjs)
## 3. Verify
- [x] 3.1 The tab renders the existing ideas; the filter narrows 62 agents to 9 for "prg"
- [ ] 3.2 After the harness deploy: Needs saved, a real Send, a real Keep in its stash, the History
