# Design — backend-view-presets

```
browser A ─┐   POST / PUT {id} / DELETE {id} / PUT order / PUT default      ┌─ view-presets.json
browser B ─┼──────────────────────────────────────────────────────────────►  │  { presets[], savedAt, defaultId }
browser C ─┘   ◄──── GET (load · every 20 s · on focus) — the answer of every call is the new list
                POST /import {presets, onlyIfEmpty}  — once per browser (the migration)
per browser only: manageapp.activePreset (which preset this screen shows) · manageapp.viewPresets.migratedToHub
```

- **Concurrency.** Each operation is applied to the current list under the store's lock, and the browser takes the
  answer. A rename in one browser and a delete in another both land. If two browsers update the SAME preset, the
  later one wins, which is what the Operator would expect. A refusal (full, gone, id taken) is shown as a toast, and
  the list is re-read.
- **Migration.** It runs once per browser, recorded in `manageapp.viewPresets.migratedToHub`. "Keep them here only"
  also marks it, so the offer doesn't come back. The old local list itself is never deleted, so it stays recoverable.
  - Two browsers that both have local presets: the first to load the new dashboard uploads its list to the empty hub.
    The second finds the hub non-empty, keeps its local list untouched, and is offered the presets the hub lacks.
  - On this hub, the hub copy from d6e499cd already holds the presets that were in sync, so most browsers will find
    nothing to offer.
- **Default.** `defaultId` is stored with the list, applied once per page load, and only when the browser has never
  applied a preset. Deleting that preset clears it.
- **Unchanged:** Alt+1..9 / Alt+Shift+S (Ctrl+1..9 remains the browser's own), the modified marker, update / revert,
  rename (double-click or ⋯), move, delete.
