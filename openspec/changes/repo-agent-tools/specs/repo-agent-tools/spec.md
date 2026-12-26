## ADDED Requirements

### Requirement: Repo-specific tools are declared in the repository

A repository MAY declare tools in `repo-tools.json` at its root (format `claude-web/repo-tools@1`),
and the harness SHALL read that file as the only source of a repository's own tools.
Each tool has a name, a description, declared parameters and one kind: `command` (a program the
harness runs under the checkout), `http` (a request to one of the agent's own registered local
apps) or `mcp` (a declared MCP server). The declaration travels with the repository: a checkout of
the same repository on another harness gets the same tools with no setting on that harness.

#### Scenario: Same repo, another machine

- **WHEN** a repository with a valid `repo-tools.json` is checked out and registered on another harness of the fleet
- **THEN** that harness's agent for the repository lists the same repo tools

### Requirement: Exposure to exactly that repo's agent

The harness SHALL list and dispatch a repository's command and http tools only on the repo-agent
MCP server for that repository (the repo named in the MCP URL the harness wrote), and SHALL add a
declared mcp server only to that repository's turn configuration.

#### Scenario: Another agent does not see them

- **WHEN** repo A declares tools and repo B's agent lists its tools
- **THEN** repo B's list holds the common tools only, and a call from B to one of A's tools is unknown

### Requirement: Discovery and reload without restart

The harness SHALL re-read `repo-tools.json` when its modification time or size changed, at the
moment a turn lists or calls tools or the Tools tab is opened; a file that appears, changes or
disappears (by edit, checkout or pull) takes effect on the next use.

#### Scenario: Edited between turns

- **WHEN** a tool is added to the file after the agent's last turn
- **THEN** the next `tools/list` includes it, with no harness restart

### Requirement: A broken file keeps the common tools

When `repo-tools.json` cannot be parsed or fails validation, the agent SHALL keep every common
tool, the Tools tab SHALL show the problem with the file path, and no turn SHALL fail because of it.

#### Scenario: Invalid JSON

- **WHEN** the file contains invalid JSON
- **THEN** `tools/list` returns the common tools, and the Tools tab shows the parse problem

### Requirement: The Tools tab tells repo tools from common tools

The agent dock's Tools tab SHALL show the repository's own tools as a separate group marked REPO
with the file path, each tool's kind, what it runs and its parameters, and SHALL mark a tool NEW
or CHANGED when its fingerprint differs from what the Operator last acknowledged; the common
harness tools are a separate group.

#### Scenario: A new tool appears

- **WHEN** a tool is added to the file and the Operator opens the Tools tab
- **THEN** it is listed in the repo group with a NEW mark until the Operator marks it as seen

### Requirement: Rights and safety

A repo tool SHALL run with the agent's checkout as its working directory (a declared `cwd` MUST
stay under the checkout), with the harness process environment plus only the variables the file
names, bounded by a timeout and an output cap. A tool MUST NOT take a common tool's name. With the
host setting "Require approval for new or changed repo tools" on, a tool whose fingerprint is not
acknowledged SHALL be hidden from the agent and a call to it SHALL answer `awaiting-approval`.

#### Scenario: Approval required

- **WHEN** the setting is on and a changed tool is called before the Operator approved it
- **THEN** the call is refused with status `awaiting-approval` and nothing runs

#### Scenario: Working directory escapes

- **WHEN** a tool declares `cwd: "../elsewhere"`
- **THEN** the tool is invalid, listed with its problem, and not callable

### Requirement: Fleet visibility

Each agent row of the fleet status SHALL carry the repository's repo tools read-only (count,
names, problem), for this harness from the file and for a peer from its describe; the Status
tab's agent details SHALL show them.

#### Scenario: Peer with repo tools

- **WHEN** a reachable peer describes a repository with two repo tools
- **THEN** the hub's fleet status lists those two names on that agent's row
