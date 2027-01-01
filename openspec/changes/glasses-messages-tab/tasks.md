## 1. App
- [x] 1.1 History file on the phone, written at once and on every change
- [x] 1.2 A spoken message gets its entry when it is heard; a typed one when Send is pressed
- [x] 1.3 Outcome per entry: sent, queued, not sent (no connection, busy, not signed in, HTTP code), discarded, nothing heard
- [x] 1.4 Messages tab: newest first; Send again, Send to what is picked now, Copy
## 2. Verify
- [x] 2.1 A message heard and discarded is kept and shown (test hook)
- [ ] 2.2 A real spoken message sent, and one sent again after a failure
## 3. Send to the selected agent
- [x] 3.1 The Messages tab names what is selected now (the pick of the tab with a message bar that was open last: TV, or a chat of the Phone tab) and each entry has "Send to selected"
## 4. Recordings
- [x] 4.1 Each hold is recorded to a file of the app (OpenAI speech path) and kept with its message
- [x] 4.2 Speech service fails: the recording becomes an entry of its own; "Turn into text" asks the service again, "Play" plays it
- [x] 4.3 Recordings are deleted with the entries that fall off the end of the history
- [x] 4.4 A kept recording seen on the Messages tab (test hook)
- [ ] 4.5 "Turn into text" on a real failed recording
- [ ] 4.6 The phone's own recogniser (no OpenAI key) gives the app no audio: nothing to keep on that path
