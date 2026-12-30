## 1. Page
- [x] 1.1 Skip a command older than 45 s (`staleCommand`), seq still advances
- [x] 1.2 A hidden page sends no heartbeat and takes no commands

## 2. Harness
- [x] 2.1 `RemoteCommandStore.Clear` + `POST /api/remote/reset`, relay allow-list entry
- [x] 2.2 Test: clearing drops the waiting commands and keeps the seq

## 3. Android app
- [x] 3.1 State tab: pages named "glasses" across the fleet, the hub's list, the app's belief, its diary
- [x] 3.2 Complete reset: forget belief, empty lists, restart the browser in the glasses, prove one page listens
- [x] 3.3 Move reset, PC desktop and office call off the TV tab
- [x] 3.4 A switch is not sent when no page listens; the harness is brought back first when the PC desktop shows

## 4. Verification
- [x] 4.1 Complete reset run on the glasses end to end: 15 s from the press to "exactly one page is listening" (2026-12-30)
- [x] 4.2 State tab read on the phone

## 5. Tidy-up of the app (goal loop of 2026-12-30)
- [x] 5.1 Five tabs: TV, State, PC, Claude, Doctor; the Doctor holds Harness, Display, Screens, Away, Surfing as sub-tabs
- [x] 5.2 Remote and Mouse tabs removed; hold, right click and the touch switch on the TV tab; sign-in opened from Doctor → Harness
- [x] 5.3 Claude tab: the running turn live from the run's stream; the whole conversation only on request
- [x] 5.4 Surfing list: built when the glasses' screen appears, taken only when settled, frozen under an open choice,
      drawn through the ordinary overlay route; its health on the State tab
- [x] 5.5 Doctor → Surfing: the chain as checks with repairs, and a test switch
- [ ] 5.6 Sign-in through Doctor → Harness tried with a real sign-out (needs the Operator: the password)
