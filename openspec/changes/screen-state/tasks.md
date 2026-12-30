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
- [ ] 4.1 Complete reset run on the glasses end to end (needs the hub deployed with 2.1)
- [ ] 4.2 State tab read on the phone
