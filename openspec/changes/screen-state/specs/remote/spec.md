## ADDED Requirements

### Requirement: A command that waited too long is not run
A big-screen page SHALL skip a remote command that is more than 45 seconds old when the page first reads it, and SHALL
still count it as handled.

#### Scenario: Commands piled up while no page listened
- **WHEN** commands were posted while no page was listening and a page reads them more than 45 seconds later
- **THEN** the page runs none of them and continues from the newest seq

### Requirement: A hidden page is not a screen
A big-screen page whose document is hidden SHALL NOT announce itself as a screen and SHALL NOT take remote commands; it
SHALL resume both when it becomes visible.

#### Scenario: A second harness tab sits behind the visible one
- **WHEN** two tabs named "glasses" are open in one browser and one of them is hidden
- **THEN** only the visible tab appears in the harness's list of screens and only it runs the phone's commands

### Requirement: The list of waiting commands can be emptied
The harness SHALL offer `POST /api/remote/reset`, which discards every waiting remote command, keeps the seq, and
reports how many were discarded; the fleet relay SHALL allow the same request to a peer.

#### Scenario: A reset before a fresh page is opened
- **WHEN** the list is emptied and a page with an older watermark then asks for commands
- **THEN** it receives no commands and the next command posted is the first it runs

### Requirement: The phone shows the state of the mechanism
The Glasses Desk app SHALL have a State tab that shows, read from the machines: every page named "glasses" with its
machine, what it shows and when it was last heard from; the hub's waiting commands split into younger and older than
45 seconds; what the app believes; and the app's last switches. It SHALL state in one line whether exactly one page is
listening.

#### Scenario: Two pages call themselves glasses
- **WHEN** two pages named "glasses" were heard from within the last 12 seconds
- **THEN** the State tab says so in red and names the Complete reset

### Requirement: The complete reset leaves exactly one listening page and nothing waiting
The State tab's Complete reset SHALL forget the app's belief of where the screen is, empty the hub's list and every
reachable peer's list, restart the browser in the glasses with one fresh harness page at home, and report success only
when the hub lists exactly one page named "glasses".

#### Scenario: The hub cannot empty its list yet
- **WHEN** the hub answers the reset request with an error
- **THEN** the reset says so plainly and continues with the browser restart
