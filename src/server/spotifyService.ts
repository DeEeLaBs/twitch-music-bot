import { chooseSongMatch, type SongMetadata } from './songMatch.ts';
import type { ResolvedTrackInfo } from './youtubeResolver.ts';
import crypto from 'node:crypto';
import { spotifyPlaylistUri } from '../spotifyPlaylist.ts';
import { spotifyPlaybackPollDelayMs } from './playbackPoll.ts';
import { SecureTokenStore } from './secureTokenStore.ts';
import { pickTextMatch, prepareTextSearch } from './textSearch.ts';

export interface SpotifyDevice {
  id: string;
  name: string;
  type: string;
  is_active: boolean;
  volume_percent?: number | null;
}

export interface SpotifyPlaybackSnapshot {
  connected: boolean;
  isPlaying: boolean;
  progressSeconds: number;
  durationSeconds: number;
  volume: number;
  trackUri?: string;
  trackId?: string;
  title?: string;
  artist?: string;
  albumArtUrl?: string;
  deviceId?: string;
  deviceName?: string;
}

type Listener = (snapshot: SpotifyPlaybackSnapshot) => void;
interface PendingAuth { verifier: string; expiresAt: number }

const REDIRECT_URI = 'http://127.0.0.1:3000/auth/spotify/callback';
const SCOPES = [
  'streaming',
  'user-read-email',
  'user-read-private',
  'user-read-playback-state',
  'user-read-currently-playing',
  'user-modify-playback-state',
  'playlist-modify-public',
  'playlist-modify-private',
  'playlist-read-private',
  'playlist-read-collaborative'
];

export class SpotifyService {
  private clientId = '';
  private preferredDeviceId = '';
  private lastActiveDeviceId = '';
  private accessToken = '';
  private accessTokenExpiresAt = 0;
  private refreshToken = '';
  private readonly secrets = new SecureTokenStore();
  private readonly authRequests = new Map<string, PendingAuth>();
  private readonly listeners = new Set<Listener>();
  private pollTimer: NodeJS.Timeout | null = null;
  private burstTimer: NodeJS.Timeout | null = null;
  private burstGeneration = 0;
  private lastSnapshot: SpotifyPlaybackSnapshot = { connected:false, isPlaying:false, progressSeconds:0, durationSeconds:0, volume:80 };
  private lastError = '';
  private lastPlaybackTimestamp = 0;
  private profile: { id?: string; display_name?: string; product?: string; country?: string } | null = null;

  constructor(clientId = '', preferredDeviceId = '') {
    this.clientId = clientId.trim();
    this.preferredDeviceId = preferredDeviceId.trim();
    this.refreshToken = this.secrets.get('spotifyRefreshToken');
  }

  updateConfig(clientId?: string, preferredDeviceId?: string) {
    if (typeof clientId === 'string') this.clientId = clientId.trim();
    if (typeof preferredDeviceId === 'string') this.preferredDeviceId = preferredDeviceId.trim();
  }

  start() {
    if (this.pollTimer || this.isBurstActive()) return;
    void this.poll();
  }

  stop() {
    this.clearBurst();
    if (this.pollTimer) {
      clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private isBurstActive(): boolean {
    return this.burstTimer !== null;
  }

  private clearBurst() {
    this.burstGeneration++;
    if (this.burstTimer) {
      clearTimeout(this.burstTimer);
      this.burstTimer = null;
    }
  }

  triggerPollBurst(expectedTrackChangeFromUri?: string, expectedPlayingState?: boolean) {
    this.clearBurst();
    if (this.pollTimer) {
      clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }

    const currentGeneration = this.burstGeneration;
    const oldUri = expectedTrackChangeFromUri ?? this.lastSnapshot?.trackUri;
    const oldProgress = this.lastSnapshot?.progressSeconds ?? 0;

    // Read immediately after an action, then retry while Spotify still reports the old state.
    const delays = [200, 300, 450, 650, 1000];
    let step = 0;

    const executeStep = async () => {
      if (this.burstGeneration !== currentGeneration) return;

      const snapshot = await this.poll();

      if (this.burstGeneration !== currentGeneration) return;

      if (snapshot) {
        const newUri = snapshot.trackUri;
        const newProgress = snapshot.progressSeconds;

        const trackChanged = oldUri ? (Boolean(newUri) && newUri !== oldUri) : Boolean(newUri);
        const trackRestarted = Boolean(oldUri && newUri === oldUri && oldProgress > 5 && newProgress < 2);
        const playbackStopped = !snapshot.isPlaying && !newUri;
        const stateMatched = expectedPlayingState !== undefined ? snapshot.isPlaying === expectedPlayingState : false;

        if (trackChanged || trackRestarted || playbackStopped || stateMatched || step >= delays.length) {
          this.clearBurst();
          this.scheduleNextPoll(spotifyPlaybackPollDelayMs({
            connected: true,
            isPlaying: snapshot.isPlaying,
            hasTrack: Boolean(snapshot.trackUri || snapshot.title),
            remainingSeconds: snapshot.durationSeconds - snapshot.progressSeconds
          }));
          return;
        }
      } else if (step >= delays.length) {
        this.clearBurst();
        this.scheduleNextPoll(4000);
        return;
      }

      const nextDelay = delays[step++];
      this.burstTimer = setTimeout(() => {
        void executeStep();
      }, nextDelay);
    };

    this.burstTimer = setTimeout(() => {
      void executeStep();
    }, 0);
  }

  private scheduleNextPoll(delayMs: number) {
    if (this.pollTimer) clearTimeout(this.pollTimer);
    this.pollTimer = setTimeout(() => void this.poll(), delayMs);
  }

  subscribe(listener: Listener) { this.listeners.add(listener); return () => this.listeners.delete(listener); }
  private emit(snapshot: SpotifyPlaybackSnapshot) { this.lastSnapshot = snapshot; for (const listener of this.listeners) listener({ ...snapshot }); }

  private hasPremiumProduct(): boolean {
    const product = this.profile?.product;
    if (product === 'premium') return true;
    // Spotify Development Mode apps omit `product` on GET /v1/me; only reject explicit free/open tiers.
    return Boolean(this.profile?.id) && (product === undefined || product === '');
  }

  getStatus() {
    return {
      configured: Boolean(this.clientId),
      connected: Boolean(this.refreshToken),
      premium: this.hasPremiumProduct(),
      accountName: this.profile?.display_name || '',
      accountId: this.profile?.id || '',
      preferredDeviceId: this.preferredDeviceId,
      playback: { ...this.lastSnapshot },
      lastError: this.lastError,
      redirectUri: REDIRECT_URI,
      scopes: [...SCOPES]
    };
  }

  isConnected() { return Boolean(this.refreshToken); }
  isReadyForPlayback() { return this.isConnected() && this.hasPremiumProduct(); }
  getLastError() { return this.lastError; }
  getSnapshot() { return { ...this.lastSnapshot }; }

  async createAuthorizationUrl(): Promise<string> {
    if (!this.clientId) throw new Error('Spotify Client ID fehlt. Bitte zuerst in den Einstellungen speichern.');
    const verifier = crypto.randomBytes(64).toString('base64url');
    const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
    const state = crypto.randomBytes(24).toString('base64url');
    this.authRequests.set(state, { verifier, expiresAt: Date.now() + 10 * 60_000 });
    for (const [key, pending] of this.authRequests) if (pending.expiresAt < Date.now()) this.authRequests.delete(key);
    const params = new URLSearchParams({
      response_type: 'code', client_id: this.clientId, scope: SCOPES.join(' '), redirect_uri: REDIRECT_URI,
      state, code_challenge_method: 'S256', code_challenge: challenge, show_dialog: 'true'
    });
    return `https://accounts.spotify.com/authorize?${params.toString()}`;
  }

  async handleCallback(code: string, state: string) {
    const pending = this.authRequests.get(state);
    this.authRequests.delete(state);
    if (!pending || pending.expiresAt < Date.now()) throw new Error('Spotify-Anmeldung ist abgelaufen oder ungültig. Bitte erneut verbinden.');
    const body = new URLSearchParams({
      client_id: this.clientId,
      grant_type: 'authorization_code',
      code,
      redirect_uri: REDIRECT_URI,
      code_verifier: pending.verifier
    });
    const response = await fetch('https://accounts.spotify.com/api/token', { method:'POST', headers:{'Content-Type':'application/x-www-form-urlencoded'}, body, signal:AbortSignal.timeout(12_000) });
    const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
    if (!response.ok || typeof payload.access_token !== 'string') throw new Error(`Spotify Token-Austausch fehlgeschlagen (HTTP ${response.status}).`);
    this.accessToken = payload.access_token;
    this.accessTokenExpiresAt = Date.now() + Math.max(60, Number(payload.expires_in) || 3600) * 1000 - 60_000;
    if (typeof payload.refresh_token === 'string' && payload.refresh_token) { this.refreshToken = payload.refresh_token; this.secrets.set('spotifyRefreshToken', payload.refresh_token); }
    await this.refreshProfile();
    this.lastError = '';
    return this.getStatus();
  }

  disconnect() {
    this.catalogCache.clear();
    this.refreshToken = '';
    this.secrets.set('spotifyRefreshToken', '');
    this.accessToken = '';
    this.accessTokenExpiresAt = 0;
    this.profile = null;
    this.lastSnapshot = { connected:false, isPlaying:false, progressSeconds:0, durationSeconds:0, volume:80 };
    this.lastError = '';
  }

  private async token(): Promise<string> {
    if (this.accessToken && Date.now() < this.accessTokenExpiresAt) return this.accessToken;
    const refreshToken = this.refreshToken;
    if (!refreshToken) throw new Error('Spotify ist nicht verbunden.');
    if (!this.clientId) throw new Error('Spotify Client ID fehlt.');
    const body = new URLSearchParams({ client_id:this.clientId, grant_type:'refresh_token', refresh_token:refreshToken });
    const response = await fetch('https://accounts.spotify.com/api/token', { method:'POST', headers:{'Content-Type':'application/x-www-form-urlencoded'}, body, signal:AbortSignal.timeout(12_000) });
    const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
    if (!response.ok || typeof payload.access_token !== 'string') throw new Error(`Spotify Token konnte nicht erneuert werden (HTTP ${response.status}).`);
    this.accessToken = payload.access_token;
    this.accessTokenExpiresAt = Date.now() + Math.max(60, Number(payload.expires_in) || 3600) * 1000 - 60_000;
    if (typeof payload.refresh_token === 'string' && payload.refresh_token) { this.refreshToken = payload.refresh_token; this.secrets.set('spotifyRefreshToken', payload.refresh_token); }
    return this.accessToken;
  }

  async getAccessToken() { return this.token(); }

  private async api(path: string, init: RequestInit = {}, retry = true): Promise<Response> {
    const access = await this.token();
    const headers = new Headers(init.headers || {});
    headers.set('Authorization', `Bearer ${access}`);
    const response = await fetch(`https://api.spotify.com/v1${path}`, { ...init, headers, signal:init.signal || AbortSignal.timeout(12_000) });
    if (response.status === 401 && retry) {
      this.accessToken = ''; this.accessTokenExpiresAt = 0;
      return this.api(path, init, false);
    }
    if (response.status === 429) {
      const wait = response.headers.get('retry-after') || '?';
      throw new Error(`Spotify Rate Limit aktiv. Erneut in ${wait}s versuchen.`);
    }
    return response;
  }

  private async refreshProfile() {
    const response = await this.api('/me');
    if (!response.ok) throw new Error(`Spotify Profil konnte nicht geladen werden (HTTP ${response.status}).`);
    this.profile = await response.json() as typeof this.profile;
    if (!this.hasPremiumProduct()) this.lastError = 'Spotify Premium ist für Playback erforderlich.';
  }

  async devices(): Promise<SpotifyDevice[]> {
    const response = await this.api('/me/player/devices');
    if (!response.ok) throw new Error(`Spotify Geräte konnten nicht geladen werden (HTTP ${response.status}).`);
    const payload = await response.json() as { devices?: SpotifyDevice[] };
    return Array.isArray(payload.devices) ? payload.devices.filter(device => Boolean(device.id)) : [];
  }

  setPreferredDevice(deviceId: string) { this.preferredDeviceId = deviceId.trim(); }

  private async targetDeviceId(): Promise<string | undefined> {
    const devices = await this.devices().catch(() => []);
    const active = devices.find(device => device.is_active);
    if (active?.id) {
      this.lastActiveDeviceId = active.id;
      return active.id;
    }
    const lastId = this.lastActiveDeviceId || this.lastSnapshot?.deviceId;
    if (lastId && devices.some(device => device.id === lastId)) {
      return lastId;
    }
    if (this.preferredDeviceId && devices.some(device => device.id === this.preferredDeviceId)) {
      return this.preferredDeviceId;
    }
    return devices[0]?.id || this.preferredDeviceId || undefined;
  }

  async transferPlayback(deviceId: string, play = false) {
    const response = await this.api('/me/player', { method:'PUT', headers:{'Content-Type':'application/json'}, body:JSON.stringify({device_ids:[deviceId], play}) });
    if (!response.ok && response.status !== 204) throw new Error(`Spotify Gerätewechsel fehlgeschlagen (HTTP ${response.status}).`);
    this.preferredDeviceId = deviceId;
    return true;
  }

  async playPlaylist(uri: string): Promise<boolean> {
    if (!/^spotify:playlist:[A-Za-z0-9]{22}$/.test(uri)) throw new Error('Ungültige Spotify-Playlist.');
    return this.playUri(uri);
  }

  async playUri(uri: string): Promise<boolean> {
    if (!this.isReadyForPlayback()) { await this.refreshProfile(); if (!this.isReadyForPlayback()) throw new Error('Spotify Premium ist nicht aktiv.'); }
    const deviceId = await this.targetDeviceId();
    if (!deviceId) throw new Error('Kein Spotify-Connect-Gerät verfügbar. Öffne Spotify oder den SDK-Player.');
    const playlist = uri.startsWith('spotify:playlist:');
    const body = playlist ? { context_uri: uri, position_ms: 0 } : { uris: [uri], position_ms: 0 };
    const response = await this.api(`/me/player/play?device_id=${encodeURIComponent(deviceId)}`, { method:'PUT', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body) });
    if (!response.ok && response.status !== 204) throw new Error(`Spotify Wiedergabe fehlgeschlagen (HTTP ${response.status}).`);
    // Starting a playlist context clears shuffle and keeps one order until it is
    // toggled again. Shuffle after play, off then on, so each fallback start is a new order.
    if (playlist) {
      await this.setPlaylistShuffle(deviceId, false);
      await this.setPlaylistShuffle(deviceId, true);
    }
    this.preferredDeviceId = deviceId;
    if (typeof this.triggerPollBurst === 'function') {
      this.triggerPollBurst();
    }
    return true;
  }

  private async setPlaylistShuffle(deviceId: string, enabled: boolean): Promise<void> {
    const shuffle = await this.api(`/me/player/shuffle?state=${enabled ? 'true' : 'false'}&device_id=${encodeURIComponent(deviceId)}`, { method: 'PUT' });
    if (!shuffle.ok) throw new Error(`Spotify-Playlist: Shuffle fehlgeschlagen (HTTP ${shuffle.status}).`);
  }

  async play(): Promise<boolean> {
    const d = await this.targetDeviceId();
    const r = await this.api(`/me/player/play${d ? `?device_id=${encodeURIComponent(d)}` : ''}`, { method: 'PUT' });
    if (!r.ok && r.status !== 204) throw new Error(`Spotify Play fehlgeschlagen (HTTP ${r.status}).`);
    if (typeof this.triggerPollBurst === 'function') this.triggerPollBurst(undefined, true);
    return true;
  }

  async pause(): Promise<boolean> {
    const d = await this.targetDeviceId();
    const r = await this.api(`/me/player/pause${d ? `?device_id=${encodeURIComponent(d)}` : ''}`, { method: 'PUT' });
    if (!r.ok && r.status !== 204) throw new Error(`Spotify Pause fehlgeschlagen (HTTP ${r.status}).`);
    if (typeof this.triggerPollBurst === 'function') this.triggerPollBurst(undefined, false);
    return true;
  }

  async next(): Promise<boolean> {
    const d = await this.targetDeviceId();
    const r = await this.api(`/me/player/next${d ? `?device_id=${encodeURIComponent(d)}` : ''}`, { method: 'POST' });
    if (!r.ok && r.status !== 204) throw new Error(`Spotify Skip fehlgeschlagen (HTTP ${r.status}).`);
    if (typeof this.triggerPollBurst === 'function') this.triggerPollBurst(this.lastSnapshot?.trackUri);
    return true;
  }

  async previous(): Promise<boolean> {
    const d = await this.targetDeviceId();
    const r = await this.api(`/me/player/previous${d ? `?device_id=${encodeURIComponent(d)}` : ''}`, { method: 'POST' });
    if (!r.ok && r.status !== 204) throw new Error(`Spotify Zurück fehlgeschlagen (HTTP ${r.status}).`);
    if (typeof this.triggerPollBurst === 'function') this.triggerPollBurst(this.lastSnapshot?.trackUri);
    return true;
  }

  async setVolume(volume: number): Promise<boolean> {
    const d = await this.targetDeviceId();
    const v = Math.max(0, Math.min(100, Math.round(volume)));
    const r = await this.api(`/me/player/volume?volume_percent=${v}${d ? `&device_id=${encodeURIComponent(d)}` : ''}`, { method: 'PUT' });
    if (!r.ok && r.status !== 204) throw new Error(`Spotify Lautstärke fehlgeschlagen (HTTP ${r.status}).`);
    this.lastSnapshot = { ...this.lastSnapshot, volume: v };
    this.scheduleNextPoll(200);
    return true;
  }

  private readonly pendingSearches = new Map<string, Promise<ResolvedTrackInfo>>();

  searchTrack(query: string): Promise<ResolvedTrackInfo> {
    const trimmed = query.trim();
    const pending = this.pendingSearches.get(trimmed);
    if (pending) return pending;
    const lookup = this.lookupTrack(trimmed).finally(() => this.pendingSearches.delete(trimmed));
    this.pendingSearches.set(trimmed, lookup);
    return lookup;
  }

  private async lookupTrack(trimmed: string): Promise<ResolvedTrackInfo> {
      const uriMatch = /^spotify:track:([A-Za-z0-9]{22})$/i.exec(trimmed);
      let trackId = uriMatch?.[1];
      if (!trackId) {
        try {
          const url = new URL(trimmed);
          if (url.hostname.toLowerCase() === 'open.spotify.com') {
            trackId = url.pathname.match(/^\/(?:intl-[a-z-]+\/)?track\/([A-Za-z0-9]{22})(?:\/|$)/i)?.[1];
          }
        } catch { /* Plain text search. */ }
      }
      if (trackId) {
        const response = await this.api(`/tracks/${encodeURIComponent(trackId)}`);
        if (!response.ok) throw new Error(`Spotify Suche fehlgeschlagen (HTTP ${response.status}).`);
        const track = await response.json() as any;
        if (!track?.id) throw new Error('Kein Spotify-Treffer für die Suchanfrage gefunden.');
        return this.spotifyTrackResult(track);
      }

      const plan = prepareTextSearch(trimmed);
      if (!plan.scoringQuery || !plan.spotifyQueries.length) throw new Error('Kein Spotify-Treffer für die Suchanfrage gefunden.');
      const market = /^[A-Za-z]{2}$/.test(this.profile?.country || '') ? this.profile!.country! : '';
      let lastError: Error | null = null;
      for (const variant of plan.spotifyQueries) {
        try {
          let items = await this.searchSpotifyCatalog(variant, market);
          if (!items.length && market) items = await this.searchSpotifyCatalog(variant, '');
          const picked = pickTextMatch(plan.scoringQuery, items.map(track => ({
            title: String(track?.name || ''),
            artist: Array.isArray(track?.artists) ? track.artists.map((artist: any) => artist?.name).filter(Boolean).join(', ') : '',
            track
          })), { title: plan.titleHint, artist: plan.artistHint });
          if (picked?.track?.id) return this.spotifyTrackResult(picked.track);
        } catch (error) {
          lastError = error instanceof Error ? error : new Error(String(error));
          if (/Rate Limit/i.test(lastError.message)) throw lastError;
        }
      }
      if (lastError && !/Kein Spotify-Treffer/i.test(lastError.message)) throw lastError;
      throw new Error('Kein Spotify-Treffer für die Suchanfrage gefunden.');
  }

  private spotifyTrackResult(track: any): ResolvedTrackInfo {
    const artist = Array.isArray(track.artists) ? track.artists.map((entry: any) => entry?.name).filter(Boolean).join(', ') : '';
    return {
      videoId: `spotify-${track.id}`,
      title: track.name,
      artist,
      duration: Math.round(Number(track.duration_ms || 0) / 1000),
      thumbnailUrl: track.album?.images?.[0]?.url || '',
      url: track.external_urls?.spotify || `https://open.spotify.com/track/${track.id}`,
      requestSource: 'spotify',
      spotifyUri: track.uri
    };
  }

  private readonly catalogCache = new Map<string, { items: any[]; expiresAt: number }>();
  private readonly pendingCatalogSearches = new Map<string, Promise<any[]>>();

  private searchSpotifyCatalog(query: string, market: string): Promise<any[]> {
    const accountId = this.profile?.id;
    if (!accountId || !this.isConnected()) return this.fetchSpotifyCatalog(query, market);
    const key = JSON.stringify([accountId, market, query]);
    const cached = this.catalogCache.get(key);
    if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.items);
    this.catalogCache.delete(key);
    const pending = this.pendingCatalogSearches.get(key);
    if (pending) return pending;

    const lookup = this.fetchSpotifyCatalog(query, market).then(items => {
      if (items.length && this.profile?.id === accountId && this.isConnected()) {
        this.catalogCache.set(key, { items, expiresAt: Date.now() + 60_000 });
        if (this.catalogCache.size > 256) {
          const oldest = this.catalogCache.keys().next().value;
          if (oldest !== undefined) this.catalogCache.delete(oldest);
        }
      }
      return items;
    }).finally(() => this.pendingCatalogSearches.delete(key));
    this.pendingCatalogSearches.set(key, lookup);
    return lookup;
  }

  private async fetchSpotifyCatalog(query: string, market: string, attempt = 0): Promise<any[]> {
    const marketParam = market ? `&market=${encodeURIComponent(market)}` : '';
    try {
      const response = await this.api(`/search?q=${encodeURIComponent(query)}&type=track&limit=10${marketParam}`);
      if (!response.ok) throw new Error(`Spotify Suche fehlgeschlagen (HTTP ${response.status}).`);
      const data = await response.json() as any;
      const items = Array.isArray(data?.tracks?.items) ? data.tracks.items : [];
      return items.filter((track: any) => track?.id && track.is_playable !== false && Number(track.duration_ms) > 0);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const wait = /Erneut in (\d+)s/.exec(message);
      if (wait && attempt < 1 && Number(wait[1]) <= 2) {
        await new Promise(resolve => setTimeout(resolve, Number(wait[1]) * 1000));
        return this.fetchSpotifyCatalog(query, market, attempt + 1);
      }
      throw error;
    }
  }

  async matchTrack(source: SongMetadata) {
    const items = await this.searchSpotifyCatalog(`${source.artist} ${source.title}`,this.profile?.country || '');
    const chosen = chooseSongMatch(source,items.filter(item=>typeof item.uri==='string'&&/^spotify:track:[A-Za-z0-9]{22}$/.test(item.uri)).map(item=>({id:item.uri,title:String(item.name||''),artist:(item.artists||[]).map((artist:{name:string})=>artist.name).join(', '),duration:Number(item.duration_ms)/1000,track:item})));
    if(!chosen)throw new Error('Kein eindeutiger Spotify-Treffer für den Song gefunden.');
    return this.spotifyTrackResult(chosen.track);
  }

  async resolvePlaylistTrack(track: { title: string; artist: string; duration?: number }): Promise<{ state: 'matched' | 'ambiguous' | 'not_found'; uri?: string }> {
    const normalize = (value: string) => value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/\((?:official\s*)?(?:music\s*)?(?:video|audio|lyrics?)\)|\[(?:official\s*)?(?:music\s*)?(?:video|audio|lyrics?)\]/gi, '')
      .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    if (!normalize(track.title) || !normalize(track.artist) || /^(unknown artist|unknown|unbekannt)$/i.test(track.artist.trim())) return { state: 'ambiguous' };
    const items = await this.searchSpotifyCatalog(`${track.title} ${track.artist}`, this.profile?.country || '');
    const matches = items.filter(item => typeof item.uri === 'string' && /^spotify:track:[A-Za-z0-9]{22}$/.test(item.uri) &&
      normalize(String(item.name || '')) === normalize(track.title) &&
      normalize((item.artists || []).map((artist: { name: string }) => artist.name).join(', ')) === normalize(track.artist) &&
      (!track.duration || (Number.isFinite(item.duration_ms) && Math.abs(item.duration_ms / 1000 - track.duration) <= 5)));
    const uris = [...new Set(matches.map(item => String(item.uri)))];
    return uris.length === 1 ? { state: 'matched', uri: uris[0] } : { state: items.length ? 'ambiguous' : 'not_found' };
  }

  private playlistWrites: Promise<unknown> = Promise.resolve();
  addToPlaylist(playlistIdOrUri: string, trackUri: string): Promise<{ success: boolean; alreadyExists?: boolean; error?: string; uncertain?: boolean }> {
    const operation = this.playlistWrites.then(() => this.addUniquePlaylistTrack(playlistIdOrUri, trackUri));
    this.playlistWrites = operation.catch(() => undefined);
    return operation;
  }
  private async addUniquePlaylistTrack(playlistIdOrUri: string, trackUri: string): Promise<{ success: boolean; alreadyExists?: boolean; error?: string; uncertain?: boolean }> {
    let writeStarted = false;
    try {
      const playlistId = spotifyPlaylistUri(playlistIdOrUri).split(':')[2];
      if (!playlistId || !/^spotify:track:[A-Za-z0-9]{22}$/.test(trackUri)) return { success: false, uncertain: false, error: 'Ungültige Spotify-Playlist oder Track-ID.' };
      // Never trust a cached membership check after an uncertain POST result.
      for (let offset = 0; ; offset += 50) {
        const page = await this.api(`/playlists/${playlistId}/items?limit=50&offset=${offset}`);
        if (!page.ok) return { success: false, uncertain: false, error: `Spotify Playlist lesen: HTTP ${page.status}. Erneut anmelden und Playlist-Berechtigung prüfen.` };
        const body = await page.json() as { items?: Array<{ item?: { uri?: string; linked_from?: { uri?: string } }; track?: { uri?: string; linked_from?: { uri?: string } } }>; next?: string | null };
        if (!Array.isArray(body.items) || (body.next !== null && typeof body.next !== 'string')) return { success: false, uncertain: false, error: 'Ungültige Spotify-Playlist-Antwort.' };
        if (body.items.some(value => [value.item?.uri, value.item?.linked_from?.uri, value.track?.uri, value.track?.linked_from?.uri].includes(trackUri))) return { success: true, alreadyExists: true };
        if (!body.next) break;
        if (offset >= 100000 || body.items.length === 0) return { success: false, uncertain: false, error: 'Spotify-Playlist konnte nicht vollständig geprüft werden.' };
      }
      writeStarted = true;
      const response = await this.api(`/playlists/${playlistId}/items`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ uris: [trackUri] })
      });
      return response.ok ? { success: true } : { success: false, uncertain: response.status >= 500, error: `Spotify Playlist schreiben: HTTP ${response.status}. Berechtigung prüfen.` };
    } catch (error) {
      const rate = /Erneut in (\d+)s/.exec(error instanceof Error ? error.message : '');
      return { success: false, uncertain: writeStarted && !rate, error: rate ? `Spotify-Anfragelimit: nach ${rate[1]} Sekunden erneut versuchen.` : 'Spotify-Anfrage nicht bestätigt. Später erneut versuchen.' };
    }
  }

  async waitForUri(uri: string, timeoutMs = 10_000): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    const recordings = new Map<string, Promise<string | undefined>>();
    const recording = (trackUri: string) => {
      const id = /^spotify:track:([A-Za-z0-9]{22})$/.exec(trackUri)?.[1];
      if (!id) return undefined;
      let lookup = recordings.get(id);
      if (!lookup) {
        lookup = this.api('/tracks/' + id).then(async response => {
          if (!response.ok) return undefined;
          const track = await response.json();
          return typeof track.external_ids?.isrc === 'string' ? track.external_ids.isrc.trim().toUpperCase() : undefined;
        }).catch(() => undefined);
        recordings.set(id, lookup);
      }
      return lookup;
    };
    while (Date.now() < deadline) {
      await this.poll();
      const observed = this.lastSnapshot.trackUri;
      if (observed && this.lastSnapshot.connected && this.lastSnapshot.isPlaying) {
        if (observed === uri) return true;
        const [wanted, actual] = await Promise.all([recording(uri), recording(observed)]);
        if (wanted && wanted === actual && this.lastSnapshot.trackUri === observed && this.lastSnapshot.connected && this.lastSnapshot.isPlaying) return true;
      }
      await new Promise(resolve => setTimeout(resolve, 350));
    }
    return false;
  }

  private isPolling = false;
  async poll(): Promise<SpotifyPlaybackSnapshot | null> {
    if (!this.isConnected() || !this.clientId) {
      if (!this.isBurstActive()) this.scheduleNextPoll(spotifyPlaybackPollDelayMs({ connected: false, isPlaying: false, hasTrack: false }));
      return null;
    }
    if (this.isPolling) return null;
    this.isPolling = true;
    let nextDelay = 3000;
    try {
      if (!this.profile) await this.refreshProfile();
      const response = await this.api('/me/player');
      if (response.status === 204) {
        const emptySnapshot: SpotifyPlaybackSnapshot = {
          connected: true,
          isPlaying: false,
          progressSeconds: 0,
          durationSeconds: 0,
          volume: this.lastSnapshot.volume,
          deviceId: this.preferredDeviceId || undefined
        };
        this.emit(emptySnapshot);
        nextDelay = spotifyPlaybackPollDelayMs({ connected: true, isPlaying: false, hasTrack: false });
        return emptySnapshot;
      }
      if (!response.ok) throw new Error(`Spotify Playback-Status fehlgeschlagen (HTTP ${response.status}).`);
      const data = await response.json() as any;
      // Spotify can briefly return a sample from before the last confirmed
      // playback change. Never turn that into a second queue transition.
      const timestamp = typeof data?.timestamp === 'number' && Number.isFinite(data.timestamp) ? data.timestamp : 0;
      if (timestamp && timestamp < this.lastPlaybackTimestamp) return this.lastSnapshot;
      if (timestamp) this.lastPlaybackTimestamp = timestamp;
      const item = data?.item;
      const isPlaying = Boolean(data?.is_playing);
      const snapshot: SpotifyPlaybackSnapshot = {
        connected:true,
        isPlaying,
        progressSeconds:Math.max(0, Number(data?.progress_ms || 0) / 1000),
        durationSeconds:Math.max(0, Number(item?.duration_ms || 0) / 1000),
        volume:Number.isFinite(data?.device?.volume_percent) ? data.device.volume_percent : this.lastSnapshot.volume,
        trackUri:typeof item?.uri === 'string' ? item.uri : undefined,
        trackId:typeof item?.id === 'string' ? item.id : undefined,
        title:typeof item?.name === 'string' ? item.name : undefined,
        artist:Array.isArray(item?.artists) ? item.artists.map((artist:any)=>artist?.name).filter(Boolean).join(', ') : undefined,
        albumArtUrl:Array.isArray(item?.album?.images) ? item.album.images[0]?.url : undefined,
        deviceId:typeof data?.device?.id === 'string' ? data.device.id : undefined,
        deviceName:typeof data?.device?.name === 'string' ? data.device.name : undefined
      };
      if (typeof data?.device?.id === 'string' && data.device.id) {
        this.lastActiveDeviceId = data.device.id;
      }
      this.lastError = '';
      this.emit(snapshot);
      nextDelay = spotifyPlaybackPollDelayMs({
        connected: true,
        isPlaying,
        hasTrack: Boolean(snapshot.trackUri || snapshot.title),
        remainingSeconds: snapshot.durationSeconds - snapshot.progressSeconds
      });
      return snapshot;
    } catch (error) {
      this.lastError = error instanceof Error ? error.message : String(error);
      this.emit({ ...this.lastSnapshot, connected:false });
      nextDelay = spotifyPlaybackPollDelayMs({ connected: false, isPlaying: false, hasTrack: false, failed: true });
      return null;
    } finally {
      this.isPolling = false;
      if (!this.isBurstActive()) {
        this.scheduleNextPoll(nextDelay);
      }
    }
  }
}

export { REDIRECT_URI as SPOTIFY_REDIRECT_URI, SCOPES as SPOTIFY_SCOPES };
