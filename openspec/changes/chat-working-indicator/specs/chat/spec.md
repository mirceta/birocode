## ADDED Requirements

### Requirement: A running turn shows a continuously moving working indicator
While a turn is streaming, the chat SHALL show a working strip pinned above the composer, outside the
transcript's scroll area, with a continuously animated element, the elapsed time since the turn started,
and the name of the tool step that is currently running when there is one. The strip SHALL disappear as
soon as the turn ends or is stopped.

#### Scenario: Long quiet tool call
- **WHEN** a turn has been running a single tool call for 90 seconds with no new transcript content
- **THEN** the working strip is visible with a moving animation, shows `1:30`, and names that tool step

#### Scenario: Transcript scrolled up
- **WHEN** the End User scrolls the transcript to an earlier message while the turn runs
- **THEN** the working strip stays visible above the composer

#### Scenario: Turn ends
- **WHEN** the turn completes or the End User presses Stop
- **THEN** the working strip is no longer rendered
