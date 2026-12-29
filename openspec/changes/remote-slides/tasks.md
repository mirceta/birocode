## 1. Remote page
- [x] 1.1 Four slides (Agents, Dashboards, Message, Controls) with scroll-snap and a tab strip; the control bar stays fixed
- [x] 1.2 Dashboards slide lists the saved view presets; default views kept as "Other views"
- [x] 1.3 Controls slide holds the target card; tapping an agent or the arch moves to it
- [x] 1.4 Words in en.json and tr.json

## 2. Big screen
- [x] 2.1 `open-view` with `preset`: applied in place in the Management App, else carried as `?preset=`
- [x] 2.2 The presets bar applies `?preset=` once loaded and listens for the apply event

## 3. Verify
- [x] 3.1 Remote tests pass; studio and Management bundles compile
- [x] 3.2 Isolated preview at phone size: three tabs, swipe changes the tab, a preset tap posts `open-view` with the preset, an agent tap lands on Controls
- [x] 3.3 On the live hub with a real big screen: a preset tap changes the dashboard on the screen
