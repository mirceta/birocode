# Tasks — chat-working-indicator

- [x] `WorkingBar` component: shimmer track, pulsing dot, label, live elapsed, current running step.
- [x] Styles in `chat.css`, incl. `prefers-reduced-motion`.
- [x] Render it from `pages/Chat.jsx` as the first child of the composer (`ChatInput`, prop `working`) while `streaming`.
- [x] i18n key `chat.working` in `en.json` and `tr.json`.
- [x] Unit test for `currentStepLabel` under `node --test`; `npm run build` passes.
- [x] Headless shot test `client/tests/ui/shot-chat-working-bar.mjs`: rendered, animated, counting, step named, pinned above the composer, survives scroll-up; desktop + phone (`docs/screenshots/chat-working-bar-*.png`).
- [ ] Eyeball in the live harness: reload :5099 (the Debug instance serves client/dist straight from the repo) and send a prompt.
