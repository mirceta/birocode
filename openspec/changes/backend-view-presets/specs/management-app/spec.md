## ADDED Requirements

### Requirement: View presets are one list on the harness, shared by every browser
The Management dashboard's view presets SHALL be stored on the harness only, as one list per harness that every browser and computer opening its dashboard shows. Each preset operation — save, update, rename, reorder, delete, set or clear the default — SHALL be a separate call that changes only that preset. Another browser SHALL show the change on its next read of the list: on load, on window focus, and every 20 seconds while visible. Which preset a screen currently shows SHALL remain per browser.

#### Scenario: Saved in one browser, seen in another
- **WHEN** the Operator saves a preset in one browser and then focuses the dashboard in another browser
- **THEN** the other browser shows the new preset, with the same name and in the same position

#### Scenario: Two browsers edit different presets at once
- **WHEN** one browser renames a preset while another deletes a different preset
- **THEN** both changes are kept

### Requirement: The harness has an optional default preset
The Operator SHALL be able to mark one preset as the default and clear it again. A browser that has never applied a preset SHALL open on the default. Deleting the default preset SHALL clear the default.

#### Scenario: A new computer
- **WHEN** the dashboard is opened on a computer that never used presets and a default is set
- **THEN** it opens on the default preset

### Requirement: A browser's old local presets are migrated without loss
On a browser's first load of this version, presets it kept locally SHALL be uploaded when the harness has none. When the harness already has presets, the harness list SHALL win and the browser's local copy SHALL be left untouched. The browser SHALL be offered the presets the harness lacks: adding them appends them, and any id both have keeps the harness's version. No local preset SHALL ever be deleted by the migration.

#### Scenario: A second browser with its own presets
- **WHEN** a browser with local presets opens the dashboard after another browser already migrated
- **THEN** it shows the harness's list and offers its own presets that the harness lacks
