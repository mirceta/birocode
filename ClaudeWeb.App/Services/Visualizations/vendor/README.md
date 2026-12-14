# Vendored libraries for visualization pages

`cytoscape.min.js` — Cytoscape.js 3.34.0 (MIT), copied verbatim from `client/node_modules/cytoscape/dist/`
(the same version the Task graph bundles). Embedded in the assembly (`viz.vendor.cytoscape.min.js`) and
inlined by `VisualizationPage.Compose` into any visualization page that mentions `cytoscape`, so a page
gets the library without any network access (the page's CSP forbids external scripts).

To upgrade: bump `cytoscape` in `client/package.json`, `npm --prefix client install`, copy the new
`dist/cytoscape.min.js` here, update the version above and `VisualizationPage.CytoscapeVersion`.
