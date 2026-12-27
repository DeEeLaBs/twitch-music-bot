# Prize Wheel

In the **Spin the Wheel** menu, configure 2 to 30 segments with text (up to 80 characters) and color. Arrow buttons reorder segments. **Save Segments** persists the configuration; unsaved drafts are protected when leaving.

In the Overlay Designer under **Alerts -> Prize Wheel**, add, position, and scale the widget. Multiple overlays may include the widget; all sources share one synchronized wheel. The designer preview shows saved segments without spinning.

**Show** displays the wheel without spinning. **Spin** starts the 6-second spin animation, keeps the result visible for 5 seconds, and hides the widget. **Hide** works in idle and result states (locked while spinning).

Selection is uniform on the server via `node:crypto.randomInt`. An operation ID makes repeated spin requests idempotent. Configuration and runtime state are separated (`data/wheel.json`, written atomically with backup). Restarts start hidden while preserving segments.

OBS widgets poll the shared state (token-protected) every 300 ms and resume running spin animations via timestamps. Reduced-motion preferences are respected. Segment text is rendered as React text.

## Verification

`tests/wheel.test.ts` covers validation, controlled winners, pointer geometry, retries, persistence, backups, storage errors, phases, reconnects, and scene persistence. `tests/wheel-api.test.ts` verifies session protection, overlay access, and concurrent HTTP spin requests.
