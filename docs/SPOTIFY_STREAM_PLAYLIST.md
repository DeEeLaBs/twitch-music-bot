# Spotify Stream Playlist Sync

`!playlist` first saves the current song persistently to the local list and then attempts to add it to the explicitly configured **Stream Playlist** on Spotify. The playback fallback playlist is not used for this.

The Stream Playlist table displays transfer status and provides **Retry** for pending or failed entries. Historical entries are not retroactively synced. Removing a track locally does not delete it from Spotify.

The connected Spotify account must be the owner or a collaborator of the target playlist. Read permissions are requested alongside write permissions so private playlists can also be checked for duplicates via the `/playlists/{id}/items` endpoints.

Known Spotify track URIs are used directly. YouTube Music tracks are matched by title and artist using strict normalized comparison and a maximum 5-second duration difference (ignoring only standalone parenthetical video/audio/lyrics tags while preserving live/remix/cover/instrumental qualifiers). Ambiguous matches stay pending.

Before writing, all pages of the target playlist are read sequentially. After an uncertain write, a 30-second cooldown applies before re-checking the playlist state; Spotify rate limits are persisted and respected.

Official references: [Get Playlist Items](https://developer.spotify.com/documentation/web-api/reference/get-playlists-items), [Add Items to Playlist](https://developer.spotify.com/documentation/web-api/reference/add-items-to-playlist), [Search](https://developer.spotify.com/documentation/web-api/reference/search).
