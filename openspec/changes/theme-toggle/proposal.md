# Header light / dark theme toggle

## Why

The web UI only had the warm light palette. On a phone in the evening, or on the living-room
screen, the Operator wants dark mode, and the browser's OS preference was not honoured either.

## What changes

- **A theme toggle in the header**, beside the mode gear: one tap flips light ↔ dark. The button
  shows the theme it switches TO (moon in light mode, sun in dark mode).
- **Device-local, like the language and the Simple/Advanced mode:** stored in `localStorage`
  (`claudeweb_theme`); the first visit follows the OS `prefers-color-scheme`.
- **Token-only implementation:** `ThemeContext` sets `data-theme` on `<html>`, and
  `global.css` redefines the `--color-*` tokens (plus `color-scheme: dark`) for dark. Every
  surface that already reads the tokens follows; the few literal whites that must not (the
  Mermaid card, the HTML preview iframe) stay white on purpose. The agent-coloured dock re-tints
  against the dark bases.
- Shown in Simple and Advanced mode alike: it is a display preference for whoever holds the phone.

## Impact

Client only: `context/ThemeContext.jsx`, `components/shared/ThemeToggle.jsx`, `layout/Layout.jsx`,
`main.jsx`, `styles/global.css`, `pages/dashboard.css`, `i18n/en.json` + `tr.json`. The Management
bundle (`manage.html`) keeps its own `prefers-color-scheme` handling and is out of scope.
