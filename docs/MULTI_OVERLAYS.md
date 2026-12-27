# Multiple Overlays

In the Overlay Designer, you can create, select, rename, duplicate, and delete named overlays. Each design has its own stable ID and dedicated OBS Browser Source URL, allowing multiple OBS sources to display different designs simultaneously.

Changes autosave after ~150 ms of debouncing and are pushed live to the matching OBS source over a protected connection (with a 1-second fallback poll). The status indicator shows saving and error states; drafts are preserved on error. Pending saves complete before switching overlays, duplicating, or leaving the designer.

Management controls live in a bar above the designer showing each overlay's name, resolution, and layer count. **Copy OBS URL** copies the selected overlay's URL. Renaming preserves the ID and OBS URL. Deleting requires confirmation and puts that URL into an error state.

On first access, the legacy design is migrated as **My Overlay** into `data/overlays.json` while `data/overlay-config.json` is preserved. Legacy OBS URLs without an overlay ID continue showing the migrated design unless deleted. Backup recovery prevents empty defaults from overwriting damaged files.

The standalone Alert Designer remains available with its own library; **Import from Alert Designer** explicitly copies clips into an overlay. Write access requires the local session; OBS reads require the overlay token.
