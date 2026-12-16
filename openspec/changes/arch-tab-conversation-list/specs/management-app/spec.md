# management-app — delta for arch-tab-conversation-list

## ADDED Requirements

### Requirement: The Arch tab lists the Operator's conversations beside the selected one
The Management App's Arch tab SHALL show a vertical selector of the arch
conversations the Operator talks in — the default conversation first, then
every non-default conversation that runs no goal — and SHALL render the
selected conversation beside it in the same conversation view as before. The
selector SHALL offer a new-conversation control, and the toolbar SHALL NOT
carry one. The selector SHALL offer three filters, remembered per browser:
Active (the default conversation, any conversation mid-turn or armed, and any
with a turn or its creation within the last hour), All (every conversation
that is not archived, with the count of those Active hides), and Archived
(only archived ones, offered when at least one exists). The Subagents tab
SHALL list only conversations that run a goal, so no conversation appears in
both tabs, and a saved or deep-linked per-conversation tab key SHALL open the
tab that lists that conversation with it selected.

#### Scenario: Two tabs, two lists
- **WHEN** the default conversation, three plain conversations and one goal conversation exist
- **THEN** the Arch tab's selector lists the default and the plain ones, the Subagents tab lists only the goal conversation, and the toolbar has no new-conversation button

#### Scenario: Quiet conversations fold under All
- **WHEN** two plain conversations had no turn for over an hour and one was created a minute ago
- **THEN** Active lists the default and the new one, and the All filter reads "2 more"

#### Scenario: Selecting a row
- **WHEN** the Operator clicks a conversation in the selector
- **THEN** that conversation renders on the right with its own composer, lanes, name and remove control

### Requirement: A plain arch conversation can be archived and brought back
The harness SHALL let the Operator archive a non-default arch conversation
that runs no goal and is not mid-turn or armed: it SHALL leave the Active and
All filters and appear only under Archived, with its record and transcript
kept. Unarchiving SHALL return it to the list, and a new turn in an archived
conversation SHALL unarchive it. Archiving the default conversation, a goal
conversation, or a conversation that is mid-turn SHALL be refused with the
reason, and nothing SHALL change.

#### Scenario: Archive and unarchive
- **WHEN** the Operator archives an idle plain conversation, then unarchives it from the Archived filter
- **THEN** it leaves All and shows under Archived with a count, and after unarchive it is back under All; both states survive a harness restart

#### Scenario: The default conversation never archives
- **WHEN** an archive is requested for the default conversation
- **THEN** it is refused and the default conversation stays listed first under every non-archived filter

#### Scenario: Using it brings it back
- **WHEN** a turn starts in an archived conversation
- **THEN** the conversation is no longer archived and counts as active
