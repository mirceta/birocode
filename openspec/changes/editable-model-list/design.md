## Design

**D1 — one catalogue per harness, beside the other dashboard settings.** `models.json` under
the data dir, `api/settings/models`, the `StatusPinsService` shape (temp+rename write, a
load failure never overwrites the file — the seed stands in memory). Not in `arch.json`: the
list is for every chat, not the arch's.

**D2 — the seed is the former static array plus the Claude 5 family, default unchanged.**
Newest first per family. `claude-fable-5-2` leads the list but `defaultId` stays
`claude-fable-5-1` (the brief). The client's `SEED_MODELS` mirrors the server's seed so a
page that has not loaded the catalogue yet (or talks to an older harness) shows the same list.

**D3 — shape validation only.** One word, printable ASCII, ≤ 120 chars, unique, ≤ 60 entries;
provider derived from the id (`claude-*` → claude; `gpt-*`, `codex*`, `o3/o4*` → codex; else
`other`) unless given. The provider is the judge of the id itself: the CLI's rejection shows in
the chat as the turn's error, nothing crashes (verified with a made-up id).

**D4 — the default is a property of the catalogue, not the first entry.** `defaultModelFor`
returns the catalogue's `defaultId` for Claude when it is a Claude id, else the family's first
model; `effectiveModelFor`, `ChatContext`, `Chat.jsx`'s "choose Claude" and the pinned agent's
engine switch all read the live catalogue, so an edited default is honoured everywhere.

**D5 — one store, every dropdown.** `modelCatalogStore` is module-level with
`useSyncExternalStore`, lazily fetched on the first subscriber; `saveModelCatalog` PUTs and
emits. The Arch pane inside the Management App is outside `Layout`'s providers, which is why
this is a store and not a context. Other tabs / devices pick a change up on their next
load (the dialog refetches when opened).

**D6 — the dialog edits a draft and saves the whole list.** `normalizeCatalog` (client)
mirrors `ModelCatalogService.Normalize` (server) so the draft shows what will be kept and the
same readable errors before the PUT. Reorder is ▲ / ▼ (keyboard-reachable), the default a
radio, the current chat's model row highlighted.

**D7 — free text stays.** The "Custom model id…" entry and the per-browser recents are
unchanged; a custom id already in the catalogue is simply picked from it.

**D8 — fleet.** Per harness by design; the dialog says so. A peer: repeat the edit there, or
copy `models.json`. Syncing settings between machines would be a new peer route and is not
part of this change.
