## ADDED Requirements

### Requirement: Drag a repo agent from Fleet Status onto the Kanban

The Fleet Status agent chips SHALL be drag sources carrying the agent's leg coordinates
(machine source id, null for this harness, plus repo id) and labels in a dedicated
dataTransfer type, and the Kanban board's cards and columns SHALL accept that type as a drop.
A drop only adds a leg; it never dispatches or pings.

#### Scenario: Drop onto an existing card adds the agent as a leg

- **WHEN** the Operator drags an agent chip onto a Kanban card that is neither manual nor externally owned and the agent is not yet a leg of it
- **THEN** the agent is added as a leg of that card through the assign endpoint in mode `add` (the same operation as `assign_task` mode add), the card keeps its status, no dispatch happens, and the board says the leg was added and that no ping was sent

#### Scenario: The agent is already a leg

- **WHEN** the dropped agent (same machine source + repo) is already a leg of the card
- **THEN** nothing changes and the board says the agent is already a leg

#### Scenario: Drop onto a column creates a DEFAULT card

- **WHEN** the Operator drops an agent chip onto a column but not onto a card
- **THEN** a new card titled exactly `DEFAULT` is created with that column's status and the agent is added as its leg, no dispatch happens, and the new card is opened and highlighted

#### Scenario: Manual and external-owner cards refuse

- **WHEN** the drop target card is manual, or has an external owner
- **THEN** the drop is refused, nothing changes, and the reason is shown on the board (the card outlined red while hovering, the banner naming the card and the reason)

#### Scenario: Agents on other machines

- **WHEN** the dragged chip belongs to an agent on another machine of the fleet
- **THEN** the leg records that machine's source id and the repo id, exactly as the leg form would

### Requirement: Drop feedback

While an agent chip is dragged over the board, the board SHALL mark which card or column
would receive it and say what the drop will do; after the drop it SHALL say what happened.

#### Scenario: Hover over a card

- **WHEN** an agent chip hovers over a card
- **THEN** the card is outlined and a banner above the board says "Add <agent> as a leg of #ref" (or the refusal reason, with a red outline)

#### Scenario: Hover over a column

- **WHEN** an agent chip hovers over a column outside any card
- **THEN** the column is outlined, a ghost "＋ DEFAULT" row appears in it, and the banner says a DEFAULT card will be created in that column with the agent as its leg

### Requirement: Side-by-side views for the drag

The management app SHALL make the drag possible by showing Fleet Status and the Kanban in one
document through its panes layout; the payload SHALL also travel through the browser's
dataTransfer so the drag works between two dashboard windows.

#### Scenario: Panes layout

- **WHEN** the dashboard is in the panes layout with the Status and Kanban panes visible
- **THEN** a chip dragged from the Status pane and dropped on the Kanban pane is handled as above, with the hover feedback naming the agent
