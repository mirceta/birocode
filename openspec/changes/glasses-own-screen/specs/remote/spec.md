## ADDED Requirements

### Requirement: The glasses app can show the harness in its own screen
The Glasses Desk app SHALL be able to show harness pages on the glasses in a screen of its own, where showing an agent
loads the address of the machine that agent lives on, and SHALL keep the pages of the machines visited loaded so that
returning to one needs no load.

#### Scenario: An agent on another machine
- **WHEN** the user picks an agent of another machine for the first time
- **THEN** that machine's harness is loaded in the app's own screen, signed in through the hub's hand-over code, with no remote command posted

#### Scenario: Back to a machine already visited
- **WHEN** the user picks an agent on a machine whose page is still loaded
- **THEN** that page is shown at once and switches to the agent in place

### Requirement: The app's own screen needs no hold on the phone for the mouse
While the app's own screen is in use, pointer moves, clicks, right clicks, drags and wheel steps from the app's pad SHALL
be delivered to the shown page by the app itself.

#### Scenario: After a phone restart
- **WHEN** the phone has no debugging connection and the accessibility service is off
- **THEN** the pad still moves the pointer and clicks in the page on the glasses

### Requirement: Chrome stays available
The app SHALL offer a switch between its own screen and Chrome on the glasses, and Chrome SHALL be the default.

#### Scenario: Switching back
- **WHEN** the user turns the own screen off
- **THEN** the app's screen closes and Chrome is shown on the glasses as before
