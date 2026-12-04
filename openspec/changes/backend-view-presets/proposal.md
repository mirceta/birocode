# View presets stored on the hub only (fleet task 0ae3e593)

## Why

The Operator wants the Management dashboard's view presets to be one list on the harness, the same on every computer.
Since d6e499cd the browser's localStorage has been the working copy. The hub got a copy only while the two lists
agreed; when they differed, a "⇅ Sync" button merged them with the browser winning. So a second computer showed its
own list until someone pressed Sync.

## What changes

- **The hub is the only store** (`view-presets.json`, the same Settings store as before):
  - one list per harness, shared by every browser and computer that opens this dashboard;
  - localStorage no longer holds the list;
  - what stays per browser is only which preset THIS screen currently shows (the highlight / "modified" marker).
- **One API call per operation**:
  - `POST` create, `PUT /{id}` update/rename, `DELETE /{id}`, `PUT /order`, `PUT /default`, `POST /import`;
  - each answers the new list, so two browsers editing different presets never overwrite each other;
  - the whole-list `PUT` stays for older bundles.
- **Propagation.** The dashboard re-reads the list every 20 s while visible and on window focus. Saving, renaming or
  deleting in one browser shows in another within that time (there is no settings push channel to ride on).
- **A default preset** (⭐, per harness): a browser that has never applied a preset opens on it. It is set or cleared
  from the preset's ⋯ menu, and deleting the default preset clears it.
- **One-time migration**, the first time a browser loads the new dashboard:
  - **Hub empty →** the browser's local presets are uploaded.
  - **Hub already has presets →** the hub wins. The browser's local copy is left untouched, and the bar offers the
    presets the hub doesn't have: "This browser has N older presets that are not on the hub — Add them / Keep them
    here only".
  - **Add them** appends the new ones (up to the 9-preset limit). An id both have keeps the hub's version, and the
    toast says how many were added and how many skipped.
  - In no case is anything deleted from a browser.
- **The ⇅ Sync button and the browser-wins merge are gone.**

## Impact

- **Server:** `ViewPresetsService` (`defaultId`; `ViewPresetsService.Ops.cs`: create / update / delete / reorder /
  default / import), `ViewPresetsController`; tests in `ViewPresetsTests`.
- **Client:**
  - `PresetsBar.jsx` (hub-backed, migration, offer, default);
  - `viewPresets.js` (the browser-wins helpers removed);
  - en/tr strings;
  - the committed manage bundle.
- **Not affected:** the pinned agents bar (its own file, `status-pins.json`) and the other dashboard preferences
  (layout, hidden panes, pane weights, filters). Those stay per browser as before.
- **Fleet:** presets are per harness: the hub's dashboard shows the hub's list, a peer's shows its own. There is no
  hub→peer sync of dashboard settings, so presets don't travel between harnesses.
