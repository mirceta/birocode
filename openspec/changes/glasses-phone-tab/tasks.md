## 1. App
- [x] 1.1 Phone tab with sub-tabs Babysitter · Chat · Claude; Claude leaves the top row
- [x] 1.2 Babysitter sub-tab: the rows-only Babysitter page fitted to the phone; a tap on a row picks the agent
- [x] 1.3 Chat sub-tab: the picked agent's chat, named on the sub-tab
## 2. Harness page
- [x] 2.1 `/remote?chat=<repoId>&source=<machine>` reads and writes through the relay
## 3. Verify
- [x] 3.1 List and a chat with an agent on another machine seen on the phone
- [ ] 3.2 A message sent from the Chat sub-tab to another machine's agent
- [x] 3.4 Goal conversations in the phone list (`&goals=1`); a tap shows the goal as the dashboard does
- [x] 3.5 The TV tab's message bar (text or hold-to-talk) sits under the Chat and Claude sub-tabs; what is about to be sent shows above it
- [ ] 3.3 A real finger tap on a row; a spoken message on the phone
## 4. Direct pages (after use on the phone)
- [x] 4.1 The Chat and Claude sub-tabs load the agent's own page (`/studio?agent=`) from its own machine, not the one-agent chat page: that page lagged and showed nothing happening while the agent worked
- [x] 4.2 Desk browser settings, 700 wide; the local app the page opens on is closed once so the chat shows
## 5. Goal conversations are written to
- [x] 5.1 With a goal conversation open (Phone tab, or the left pane in the glasses) the message bar writes to it: `POST /api/arch/send?conv=<id>`, or queued with `goals/<id>/message` when it is busy
- [ ] 5.2 A real message sent to a goal conversation
