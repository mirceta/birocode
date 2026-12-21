# Tasks — theme-toggle

- [x] `ThemeContext`: stored theme → OS preference fallback; `data-theme` on `<html>`; toggle.
- [x] `ThemeToggle` header button (moon / sun), i18n labels `theme.toDark` / `theme.toLight`.
- [x] Dark token block in `global.css` (`:root[data-theme='dark']`), `color-scheme: dark`, dock tint bases.
- [x] Provider in `main.jsx`; button in the header actions of `Layout.jsx`.
- [x] Headless shot test `client/tests/ui/shot-theme-toggle.mjs`: toggle flips `data-theme`, persists across reload, screenshots light + dark (`docs/screenshots/theme-{light,dark}.png`).
- [ ] Eyeball every tab in dark on the live harness; fix any surface still reading a literal light colour.
