# Countdown Studio

Under **Countdown** in the dashboard, separate profiles exist for **Stream Start** and **Subathon**. The existing song remaining time and simple custom timer remain intact. In the scene editor, a countdown widget can also use **Stream Start** or **Subathon** as its source. The dedicated countdown OBS URL displays title, bonus, total, and completion alert, and plays the completion sound. Scene widgets display the remaining time.

## Setup

1. Select a profile, set the initial time in hours/minutes/seconds, and save.
2. Optionally set a maximum remaining time or a fixed end timestamp.
3. Under **Time Bonuses**, enable desired sources and set bonus durations. Sources start disabled to prevent unexpected bonuses.
4. For Channel Points, load existing Twitch rewards and assign a time bonus to each desired reward, or enter the reward ID directly.
5. Under **At Zero**, configure sound, alert, chat message, auto-hide, and follow-up profile.
6. Add the dedicated OBS URL as a Browser Source (recommended: 1000 x 360 px). Allow audio playback in OBS. The URL includes a private overlay token.
7. Click **Start**. Until started, the dedicated OBS source remains invisible.

Under **Appearance -> Font -> Upload Font**, custom TTF, OTF, WOFF, and WOFF2 files up to 12 MB can be uploaded. Selection and font library are stored per profile. Preview and dedicated countdown OBS source load the font directly from the bot; no font installation is needed on the OBS machine.

Both profiles can run independently. A Twitch event can therefore extend both profiles if the corresponding source is enabled in both. Gift subs count per gifted sub according to tier; recipient notifications are not double-counted. Resubs count as one sub, not the total tenure months.

Bits and donations are calculated proportionally: 50 Bits at 60s/100 Bits add 30 seconds; 2.50 EUR at 60s/EUR add 150 seconds. Rules are matched per currency; unknown currencies are ignored without automatic currency conversion.

## Limits, Pause, and Restart

- **Unlimited extension**: no artificial cap; technical limit is 366 days remaining time.
- **Max remaining time**: bonuses are capped at the configured maximum.
- **Fixed end time**: initial time, bonuses, and pauses cannot exceed this timestamp (entered in local time).
- **Pause** freezes remaining time while bonuses continue to accrue.
- A running timer accounts for elapsed time across restarts. A paused timer stays paused unless its fixed end time has already passed.
- At zero, completion actions trigger once. State is saved before external actions so restarts do not re-trigger them.
- Audio plays inside the dedicated OBS source; both source and bot must be open. Past completion sounds are not replayed when opening the source later.
- A finished timer is not restarted by subsequent events.
- A follow-up profile starts only if it is not already running or paused. Mutual follow-up profiles are disallowed.
- Identical event IDs are persisted across restarts for 24 hours. Events older than 24 hours or prior to profile start are ignored.

## Donation Providers

Under **Donation Providers**, StreamElements, Streamlabs, and TipeeeStream can be connected independently. Connections apply to both profiles while bonus rules are configured per profile. Tokens are stored encrypted in the secrets store and never returned to the dashboard, overlay, or diagnostics responses. Leaving a token field blank preserves the stored token. Disabling disconnects the provider.

- **StreamElements:** Enter JWT and Twitch Channel ID (`channel.tips` via Astro).
- **Streamlabs:** Enter the Socket API Token (not an OAuth Access Token).
- **TipeeeStream:** Enter API Key and username (socket host resolved via the documented discovery endpoint).

Adapters automatically reconnect after disconnects. Only donations are consumed; subs, bits, and Channel Points arrive directly via Twitch EventSub. Enable only one provider for mirrored payments to avoid duplicate bonuses. Events missed during extended downtime are not backfilled.

Official APIs:
- [StreamElements Astro](https://docs.streamelements.com/websockets)
- [StreamElements Tips](https://docs.streamelements.com/websockets/topics/channel-tips)
- [Streamlabs Socket API](https://dev.streamlabs.com/docs/socket-api)
- [TipeeeStream Socket API](https://api.tipeeestream.com/api-doc/socketio)
- [Twitch EventSub](https://dev.twitch.tv/docs/eventsub/eventsub-subscription-types)

## Controls

Dashboard: start, pause, resume, reset (with confirmation), and add/subtract arbitrary seconds.

Moderators and streamers can control timers in chat (`!timer` under **Commands**, configurable as **Mod+**, **Streamer only**, or **Disabled**):

```text
!timer streamstart start
!timer subathon pause
!timer subathon resume
!timer subathon add 300
!timer subathon add -60
!timer subathon reset
```

Stream Deck includes Start, Pause, Resume, Reset (requires confirmation), +1 minute, and -1 minute for both profiles.

Persistence: `data/countdowns.json` for timer state and `data/countdown-connections.json` for non-secret connection settings (both with backups and corruption protection).
