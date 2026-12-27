# Cross-Service Song Links (Spotify <-> YouTube Music)

`!sr` (including aliases) and manual dashboard requests use `resolveForPlaybackProvider`. A link from the other service is resolved by metadata on the currently selected playback provider without changing the active player setting or interrupting playback. Existing permissions, cooldowns, blocklists, and queue limits remain enforced.

Supported inputs: single Spotify track URIs and `open.spotify.com` track links (including international and embed URLs), as well as YouTube / YouTube Music watch URLs, `youtu.be`, and single embed/shorts/live URLs. A watch URL with a playlist parameter still resolves only the specified video. Album/playlist URLs without a single track and unknown domains are rejected. Redirecting Spotify short links are not followed automatically; use the full track URL instead. Network requests target fixed provider hosts and refuse automatic redirects.

## Matching Rules

- Title and artist must match after normalizing case, accents, and punctuation. Only standalone parenthetical video/audio/lyrics tags are ignored.
- Live, remix, cover, instrumental, and other version qualifiers are preserved.
- Candidates must have a positive duration. When the source duration is known, the maximum allowed difference is five seconds.
- Multiple distinct matching provider IDs are treated as ambiguous and rejected (repeated results for the same ID are deduplicated).
- Missing or generic source artists are not auto-matched. Rejected requests are not queued and report the reason in UI or chat.

Spotify search checks up to 10 results. YouTube Music search checks up to 12 candidates and falls back to YouTube search with the same strict criteria if needed. Ambiguous results never fall back to a weaker match.

## Data and Limits

Playback ID and URL belong to the target provider. The original request, source metadata, and known Spotify/YouTube IDs are preserved in the queue item. When playing on YouTube, a known Spotify ID is stored in `sourceSpotifyUri` so `!playlist` can use it directly.

Spotify requires an active connection (and Spotify Premium for playback). YouTube/Spotify rate limits are respected. YouTube resolution uses the existing public metadata resolver rather than an official YouTube Data API key.

Official references: [Spotify Search](https://developer.spotify.com/documentation/web-api/reference/search), [Spotify Track Metadata](https://developer.spotify.com/documentation/web-api/reference/get-track), [YouTube Data API: Videos](https://developer.google.com/youtube/data/reference/rest/v3/videos/list).
