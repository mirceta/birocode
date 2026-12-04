# Tasks — backend-view-presets

- [x] Hub store: `defaultId`; per-operation create / update / delete / reorder / default / import (+ .NET tests).
- [x] API: `POST`, `PUT /{id}`, `DELETE /{id}`, `PUT /order`, `PUT /default`, `POST /import` (whole-list PUT kept for older bundles).
- [x] Dashboard: the hub is the only list (no localStorage working copy, no ⇅ Sync); re-read every 20 s and on focus; ⭐ default in the ⋯ menu; a fresh browser opens on the default.
- [x] Migration: upload to an empty hub; otherwise keep the local copy and offer the missing presets ("Add them" / "Keep them here only").
- [x] Lab 13/13 (three browser profiles), screenshots.
