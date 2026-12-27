# MusicBot Standalone for Windows (64-bit)

The portable edition bundles Node.js, the desktop UI, the integrated Spotify/YouTube Music web player, and all application dependencies. Node.js, npm, Electron, and YouTube Music Desktop do not need to be installed separately. Internet access and your Twitch / music service accounts are still required. Spotify Connect requires Spotify Premium and a Spotify Client ID. DRM components are downloaded by the bundled runtime on first online launch. Google sign-in uses the installed Edge or Chrome browser on Windows.

## Launch

1. Extract the entire ZIP archive into a writable folder (e.g., `Documents/MusicBot`).
2. Stop any previously running instance of the bot (ports `3000` and `9863`).
3. Double-click `MusicBot.exe` (or run `Start-MusicBot.bat`).
4. Follow the **First-Run Setup Wizard** or sign in under **Setup**. Closing the main window also stops the bundled bot server.

Keep the entire folder together—the `.exe` alone is not sufficient.
- Dashboard: `http://127.0.0.1:3000`
- OBS Overlay: `http://127.0.0.1:3000/overlay`
- OBS Dock: `http://127.0.0.1:3000/dock/player`

## Settings and Credentials

The package contains no personal credentials. Bot settings are stored in `data/`, and web player sessions in `data/browser-profile/`. To migrate settings, stop both versions, back up your existing `data/` folder, and copy its config/state files into `Portable/data/` (`secrets.json` and `.secret-key` belong together; do not copy PID or `.log` files).

## Troubleshooting and Development

Startup errors are logged to `data/server-stderr.log` and desktop errors to `data/electron-crash.log`. Developers can build a new portable package with `npm run build:standalone` (requires the desktop runtime installed in `desktop/` and internet access to fetch the Node.js license).
