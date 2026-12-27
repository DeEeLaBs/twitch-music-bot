# Native Window Controls on Windows

Only the main Electron window enables `titleBarStyle: hidden` together with `titleBarOverlay`. Native minimize, maximize/restore, and close buttons are preserved without custom HTML window buttons or an extra visible titlebar. The standard native window frame remains active for resizing and Windows snap behavior.

The desktop runtime uses Castlabs Electron 44.1.0. Options are defined in `desktop/windowChrome.cjs` and applied exclusively to the main window (other OSes and secondary player/login windows keep default options).

The UI reads the native Window Controls Overlay geometry directly without extra preload or IPC APIs. On resize, the UI updates the reserved top-right area; Overlay, Alert, and Dock designers account for this space in their toolbars while keeping a 10 px drag strip along the top edge.

When the navigation drawer is open, `is-menu-open` disables drag regions so the close button and backdrop reliably receive clicks. The morph animation animates a `clip-path` mask around the fixed-size drawer (600/440 ms), preserves progress on direction changes, and respects reduced-motion settings.
