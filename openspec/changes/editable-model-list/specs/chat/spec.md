## ADDED Requirements

### Requirement: The agent chats' model list is a persisted, editable catalogue
The harness SHALL keep one model catalogue per harness — `{ models: [{ id, label, provider,
notes }], defaultId }` — persisted beside the other dashboard settings and served by
`GET`/`PUT /api/settings/models`. The model dropdown of every agent chat (repo agents and the
arch) SHALL be driven by that catalogue, not by a hard-coded list; the free-text model id entry
SHALL keep working. A fresh harness SHALL be seeded with the list the client shipped plus
`claude-fable-5-2`, `claude-opus-5-5`, `claude-sonnet-5-5` and `claude-haiku-5-5`, keeping
`claude-fable-5-1`, and the default SHALL remain `claude-fable-5-1`. The server SHALL validate
the shape only (one word, printable ASCII, unique, at most 60 entries), derive the provider
from the id when not given, keep the default inside the list, and refuse an invalid list with
a readable error without writing. A chosen id SHALL be passed through to the provider exactly
as today; an unknown id SHALL show the provider's error in the chat, never crash it.

#### Scenario: Fable 5.2 is in the dropdown
- **WHEN** the Operator opens the model dropdown in the arch chat or a repo-agent chat on a fresh harness
- **THEN** it offers Fable 5.2, Fable 5.1, Opus 5.5, Sonnet 5.5, Haiku 5.5 and the rest of the seed, with Fable 5.1 marked as the default

#### Scenario: An unknown id
- **WHEN** a chat sends with a model id the provider does not know
- **THEN** the id is passed through unchanged and the provider's error appears in the chat as the turn's error

### Requirement: Manage models from the dropdown, live for every open chat
The dropdown's last entry, "Manage models…", SHALL open a dialog listing the catalogue with
label, id, provider and notes, where the Operator can add, edit, remove, reorder and set the
default. Saving SHALL PUT the whole list, and every open model dropdown on that page SHALL
show the new list without a reload; the list SHALL be shared by every conversation on that
harness. The dialog SHALL state that the list is per harness and how another machine picks a
new model up (repeat the edit there, or copy `models.json`).

#### Scenario: Add a model the day it ships
- **WHEN** the Operator adds `claude-fable-5-3` with label "Fable 5.3" in the dialog and saves
- **THEN** `PUT /api/settings/models` carries the whole list with it, the open dropdown offers "Fable 5.3" at once, picking it posts `claude-fable-5-3` as that chat's model, and a reload starts from the saved list

#### Scenario: Remove and default
- **WHEN** the Operator removes a model that was the default and saves
- **THEN** the default falls back to the first Claude model in the list and the dropdown follows
