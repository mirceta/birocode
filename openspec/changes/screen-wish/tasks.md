## 1. Harness
- [ ] 1.1 `ScreenWish` store: one wish per screen name, last write wins, with verdict and reason
- [ ] 1.2 Compare loop: locate the screen (home list, then peers through the relay), plan one corrective command, retry, time out
- [ ] 1.3 `PUT /api/remote/wish`, `GET /api/remote/wish?screen=`
- [ ] 1.4 Newest page per name wins: an older page with the same name stands down
- [ ] 1.5 Tests: wish replaced, corrective command goes to where the screen is, verdict turns to showing, timeout with reason

## 2. PC desktop page
- [ ] 2.1 Reports in as a screen and leaves when the wish is no longer the PC desktop

## 3. Android app
- [ ] 3.1 A swipe sets the wish; the label shows the verdict
- [ ] 3.2 The surfed list is frozen while a choice is open
- [ ] 3.3 State tab shows wish and verdict
- [ ] 3.4 Remove the app's own locating and waiting code once 1–3 have held for a day

## 4. Verification
- [ ] 4.1 Twenty switches in a row across home, another machine, a dashboard view and the PC desktop
