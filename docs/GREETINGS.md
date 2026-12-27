# Personal Viewer Greetings

## Setup

1. In the **Greetings** menu, resolve and add a Twitch login. The stable Twitch user ID is stored so later username changes do not create duplicate greetings.
2. Upload a sound (MP3, WAV, OGG; max 12 MB) and/or GIF (max 8 MB, 4096x4096 px) per person. Both outputs can be toggled independently. Configure volume and duration (1–30 seconds). Duration also caps sound playback.
3. In the Overlay Designer, add, position, and save the **Greetings** widget, then select that overlay as the output in the Greetings menu. Audio-only greetings still require the widget in an active OBS browser source (visually transparent).
4. **Test Preview** plays locally in the management UI only—it creates no live event, does not claim the output source, and does not consume the greeting marker.

There is no default greeting for unconfigured users and no trigger on chat join alone. The first real message counts even if it is a command.

## Live Session and Once-Per-Stream Guarantee

Stream ID, channel ID, and start time come from Twitch **Get Streams**. Status is refreshed every 15 seconds and verified before matching messages. Without active greeting profiles, no extra Twitch requests are made. When offline or unknown, no greeting is consumed. Simulated chat messages, overlay replays, messages older than 15 seconds, foreign channels, and bot echoes are ignored.

Already-greeted user IDs are atomically persisted in `data/greetings.json` before queuing, preventing duplicates across restarts or reconnects. The last eight real stream sessions are retained, with backup recovery and overwrite protection.

## Output and Interruptions

- Only the selected overlay with a visible Greetings widget may claim events. A short-lived lease (renewed every 500 ms, expiring after 4 seconds) prevents multiple browser copies from playing simultaneously.
- The queue holds up to 20 greetings; entries expire 60 seconds after queuing.
- Processing prefers **at-most-once** over replay: if an output fails, reloads, or disconnects mid-greeting, it is not replayed.
- Broken media delays the queue at most up to the configured duration.

## Optional Chat Greeting

Each profile also supports `chatEnabled` and `chatMessage` with a separate toggle, text input, and local preview. `{user}` expands to the mentioned Twitch login and `{name}` to the display name.

Chat greetings are sent via the existing Twitch bot connection on the first accepted live message without requiring an OBS source or occupying the media queue. Text is limited to 250 characters (control characters, newlines, and leading chat commands are rejected) and formatted within 350 UTF-8 bytes.

References: [Twitch Get Streams](https://dev.twitch.tv/docs/api/reference/#get-streams), [Twitch IRC](https://dev.twitch.tv/docs/chat/irc).
