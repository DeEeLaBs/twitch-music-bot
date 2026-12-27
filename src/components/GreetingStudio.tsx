import { Bell, Users, Monitor, Volume2, Image, Plus, Save, Trash2, Play, Square, Search, MessageSquare } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatGreetingChat, type GreetingProfile, type GreetingSettings } from '../greetings.ts';
import { apiFetch } from '../apiClient.ts';
import { uiText } from '../translations.ts';
import { GreetingPlayback } from './GreetingWidget.tsx';

interface Snapshot { settings: GreetingSettings; status: string; streamId: string; queued: number; outputConnected: boolean; storageError: string }

async function request(url: string, body?: unknown) {
  const response = await apiFetch(url, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || uiText('Anfrage fehlgeschlagen.', 'Request failed.'));
  return data;
}

export function GreetingStudio() {
  const [settings, setSettings] = useState<GreetingSettings>({ outputOverlayId: '', profiles: [] });
  const [status, setStatus] = useState<Snapshot | null>(null);
  const [overlays, setOverlays] = useState<Array<{ id: string; name: string; ready: boolean }>>([]);
  const [selected, setSelected] = useState('');
  const [login, setLogin] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [preview, setPreview] = useState<{ profile: GreetingProfile; until: number; id: string } | null>(null);
  const saved = useRef('');
  const [savedVersion, setSavedVersion] = useState(0);
  const dirty = !!saved.current && JSON.stringify(settings) !== saved.current;
  const [filter, setFilter] = useState('');
  const visibleProfiles = settings.profiles.filter(p => `${p.name} ${p.login}`.toLowerCase().includes(filter.toLowerCase()));
  const profile = settings.profiles.find(p => p.userId === selected);

  useEffect(() => {
    let stopped = false;
    void Promise.all([request('/api/v1/greetings'), request('/api/v1/overlays')]).then(async ([data, list]) => {
      const documents = await Promise.all(list.overlays.map((item: { id: string }) => request(`/api/v1/overlays/${item.id}`)));
      if (stopped) return;
      setSettings(data.settings);
      saved.current = JSON.stringify(data.settings);
      setStatus(data);
      setSelected(data.settings.profiles[0]?.userId || '');
      setOverlays(documents.map(item => ({ id: item.id, name: item.name, ready: !!item.options.scene?.widgets.some((w: { type: string; visible: boolean }) => w.type === 'greeting' && w.visible) })));
    }).catch(error => { if (!stopped) setNote(error.message); });
    const timer = setInterval(() => void request('/api/v1/greetings').then(data => { if (!stopped) setStatus(data); }).catch(() => { if (!stopped) setNote(uiText('Status konnte nicht aktualisiert werden.', 'Could not refresh status.')); }), 5000);
    return () => { stopped = true; clearInterval(timer); };
  }, []);

  useEffect(() => {
    if (!dirty) return;
    const leave = (event: Event) => { if (!window.confirm(uiText('Ungespeicherte Begrüßungs-Einstellungen verwerfen?', 'Discard unsaved greeting settings?'))) event.preventDefault(); };
    const unload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('overlay:before-leave', leave);
    window.addEventListener('beforeunload', unload);
    return () => { window.removeEventListener('overlay:before-leave', leave); window.removeEventListener('beforeunload', unload); };
  }, [dirty, savedVersion]);

  const patch = (values: Partial<GreetingProfile>) => setSettings(current => ({ ...current, profiles: current.profiles.map(p => p.userId === selected ? { ...p, ...values } : p) }));

  const save = async () => {
    setBusy(true); setNote('');
    const submitted = structuredClone(settings);
    try {
      const data = await request('/api/v1/greetings', submitted);
      saved.current = JSON.stringify(data.settings);
      setSettings(data.settings);
      setStatus(data);
      setSavedVersion(n => n + 1);
      setNote(uiText('Begrüßungen gespeichert.', 'Greetings saved.'));
    } catch (error) { setNote((error as Error).message); }
    finally { setBusy(false); }
  };

  const add = async () => {
    setBusy(true); setNote('');
    try {
      const person = await request(`/api/v1/greetings/resolve?login=${encodeURIComponent(login.trim().replace(/^@/, ''))}`);
      setSettings(current => current.profiles.some(p => p.userId === person.userId)
        ? current
        : { ...current, profiles: [...current.profiles, { ...person, enabled: true, soundEnabled: false, soundUrl: '', volume: 50, gifEnabled: false, gifUrl: '', seconds: 5, chatEnabled: false, chatMessage: '' }] });
      setSelected(person.userId); setLogin(''); setFilter('');
    } catch (error) { setNote((error as Error).message); }
    finally { setBusy(false); }
  };

  const upload = async (file: File | undefined, kind: 'gif' | 'sound') => {
    if (!file || !profile) return;
    setBusy(true); setNote('');
    try {
      if (file.size > (kind === 'gif' ? 8 : 12) * 1024 * 1024) throw new Error(uiText('GIF maximal 8 MB, Sound maximal 12 MB.', 'GIF max 8 MB, sound max 12 MB.'));
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error(uiText('Datei konnte nicht gelesen werden.', 'Could not read file.')));
        reader.readAsDataURL(file);
      });
      const extension = file.name.split('.').pop()?.toLowerCase();
      const mime = kind === 'gif' ? 'image/gif' : extension === 'mp3' ? 'audio/mpeg' : extension === 'ogg' ? 'audio/ogg' : 'audio/wav';
      const result = await request('/api/v1/greetings/media', { kind, dataUrl: dataUrl.replace(/^data:[^;]*;/, `data:${mime};`) });
      patch(kind === 'gif' ? { gifUrl: result.url } : { soundUrl: result.url });
      setNote(uiText('Datei hochgeladen. Aktivieren und Einstellungen speichern.', 'File uploaded. Enable it and save settings.'));
    } catch (error) { setNote((error as Error).message); }
    finally { setBusy(false); }
  };

  return (
    <section className="greeting-studio" aria-labelledby="greeting-heading">
      <header className="greeting-heading">
        <div>
          <span className="greeting-eyebrow"><Bell size={14} aria-hidden="true" /> COMMUNITY</span>
          <h2 id="greeting-heading">{uiText('Persönliche Begrüßungen', 'Personal Greetings')}</h2>
          <p>{uiText('Ein besonderer Empfang bei der ersten Nachricht pro Stream.', 'A special welcome on each viewer’s first message per stream.')}</p>
        </div>
        <div className="greeting-statuses" aria-label={uiText('Verbindungsstatus', 'Connection status')}>
          <span className={status?.status === 'live' ? 'is-connected' : ''}><i />{status?.status === 'live' ? uiText('Stream live', 'Stream live') : status?.status === 'offline' ? uiText('Stream offline', 'Stream offline') : uiText('Streamstatus unbekannt', 'Stream status unknown')}</span>
          <span className={status?.outputConnected ? 'is-connected' : ''}><i />OBS {status?.outputConnected ? uiText('verbunden', 'connected') : uiText('nicht verbunden', 'disconnected')}</span>
          <span>{status?.queued || 0} {uiText('in Warteschlange', 'queued')}</span>
        </div>
      </header>
      {status?.storageError && <div className="greeting-notice is-error" role="alert">{status.storageError}</div>}
      {note && <div className="greeting-notice" role="status">{note}</div>}
      {!saved.current && !note && <p role="status">{uiText('Begrüßungen werden geladen …', 'Loading greetings …')}</p>}

      <fieldset className="greeting-controls" disabled={busy || !saved.current}>
        <section className="greeting-output" aria-labelledby="greeting-output-heading">
          <div className="greeting-section-intro">
            <span className="greeting-section-icon"><Monitor size={20} aria-hidden="true" /></span>
            <div>
              <h3 id="greeting-output-heading">{uiText('Ausgabe im Stream', 'Stream Output')}</h3>
              <p>{uiText('Hier werden Sound und GIF für alle Personen ausgegeben.', 'Sound and GIFs for all viewers play through this overlay.')}</p>
            </div>
          </div>
          <label className="greeting-field">
            {uiText('Ausgabe-Overlay', 'Output overlay')}
            <select value={settings.outputOverlayId} onChange={e => setSettings(current => ({ ...current, outputOverlayId: e.target.value }))}>
              <option value="">{uiText('Keine Ausgabe', 'No output')}</option>
              {overlays.map(o => <option key={o.id} value={o.id}>{o.name}{o.ready ? '' : uiText(' · Widget fehlt', ' · Widget missing')}</option>)}
            </select>
          </label>
          <details className="greeting-help">
            <summary>{uiText('So richtest du die Ausgabe ein', 'How to set up output')}</summary>
            <p>{uiText(
              'Füge im Overlay-Designer das Widget Begrüßungen hinzu und wähle dieses Overlay hier aus. Öffne die OBS-Adresse als Browserquelle. Auch Begrüßungen nur mit Sound benötigen diese Quelle. Reine Chat-Begrüßungen funktionieren ohne OBS. Bei mehreren geöffneten Kopien spielt nur eine ab.',
              'Add the Greetings widget in the Overlay Designer and select that overlay here. Open its OBS URL as a Browser Source. Audio-only greetings also need this source; chat-only greetings work without OBS. When multiple copies are open, only one plays.'
            )}</p>
          </details>
          {settings.outputOverlayId && overlays.some(o => o.id === settings.outputOverlayId && !o.ready) && (
            <p className="greeting-warning">{uiText('In diesem Overlay fehlt ein sichtbares Begrüßungs-Widget.', 'This overlay is missing a visible Greetings widget.')}</p>
          )}
        </section>

        <div className="greeting-workspace">
          <aside className="greeting-people" aria-labelledby="greeting-people-heading">
            <header className="greeting-section-title"><h3 id="greeting-people-heading"><Users size={18} aria-hidden="true" />{uiText('Personen', 'Viewers')}</h3><span>{settings.profiles.length}</span></header>
            <form className="greeting-add" onSubmit={e => { e.preventDefault(); void add(); }}>
              <label className="greeting-field">{uiText('Twitch-Login', 'Twitch login')}<input autoComplete="off" placeholder={uiText('@zuschauername', '@viewername')} value={login} onChange={e => setLogin(e.target.value)} maxLength={26} /></label>
              <button className="greeting-primary" disabled={!login.trim()}><Plus size={16} aria-hidden="true" />{uiText('Person hinzufügen', 'Add viewer')}</button>
            </form>
            {settings.profiles.length > 0 && (
              <label className="greeting-search">
                <Search size={16} aria-hidden="true" />
                <input type="search" aria-label={uiText('Personen durchsuchen', 'Search viewers')} placeholder={uiText('Person suchen …', 'Search viewer …')} value={filter} onChange={e => setFilter(e.target.value)} />
              </label>
            )}
            <div className="greeting-person-list" aria-label={uiText('Personenliste', 'Viewer list')}>
              {visibleProfiles.map(p => (
                <button type="button" className={`greeting-person${p.userId === selected ? ' is-selected' : ''}`} aria-pressed={p.userId === selected} key={p.userId} onClick={() => { setPreview(null); setSelected(p.userId); }}>
                  <span className="greeting-avatar" aria-hidden="true">{p.name.slice(0, 1).toUpperCase()}</span>
                  <span className="greeting-person-text">
                    <strong>{p.name}</strong>
                    <small>@{p.login}</small>
                    <span className="greeting-person-tags">
                      {!p.enabled ? uiText('Pausiert', 'Paused') : [p.soundEnabled && 'Sound', p.gifEnabled && 'GIF', p.chatEnabled && 'Chat'].filter(Boolean).join(' · ') || uiText('Noch keine Ausgabe', 'No output enabled')}
                    </span>
                  </span>
                </button>
              ))}
              {settings.profiles.length === 0 && <p className="greeting-list-empty">{uiText('Füge deine erste Person über ihren Twitch-Namen hinzu.', 'Add your first viewer by their Twitch username.')}</p>}
              {settings.profiles.length > 0 && visibleProfiles.length === 0 && <p className="greeting-list-empty">{uiText('Keine passende Person gefunden.', 'No matching viewer found.')}</p>}
            </div>
          </aside>

          {profile ? (
            <section className="greeting-profile" aria-labelledby="greeting-person-heading">
              <header className="greeting-profile-heading">
                <div><span className="greeting-eyebrow">{uiText('BEGRÜSSUNG BEARBEITEN', 'EDIT GREETING')}</span><h3 id="greeting-person-heading">{profile.name}</h3><span className="greeting-handle">@{profile.login}</span></div>
                <label className="greeting-toggle"><input type="checkbox" checked={profile.enabled} onChange={e => patch({ enabled: e.target.checked })} /><span>{uiText('Begrüßung aktiv', 'Greeting active')}</span></label>
              </header>

              <div className="greeting-media-grid">
                <section className="greeting-media" aria-labelledby="greeting-sound-heading">
                  <h4 id="greeting-sound-heading"><Volume2 size={20} aria-hidden="true" />Sound</h4>
                  <p>{uiText('Spiele einen persönlichen Begrüßungssound ab.', 'Play a personal greeting sound.')}</p>
                  <label className="greeting-toggle"><input type="checkbox" disabled={!profile.soundUrl} checked={profile.soundEnabled} onChange={e => patch({ soundEnabled: e.target.checked })} /><span>{uiText('Sound aktivieren', 'Enable sound')}</span></label>
                  <label className="greeting-upload">{profile.soundUrl ? uiText('Sound ersetzen', 'Replace sound') : uiText('Sound hochladen', 'Upload sound')}<input type="file" accept=".mp3,.wav,.ogg" onChange={e => { void upload(e.target.files?.[0], 'sound'); e.target.value = ''; }} /><small>{uiText('MP3, WAV oder OGG · maximal 12 MB', 'MP3, WAV or OGG · max 12 MB')}</small></label>
                  <span className="greeting-file-state">{profile.soundUrl ? uiText('Sound hinterlegt', 'Sound uploaded') : uiText('Noch kein Sound hinterlegt', 'No sound uploaded yet')}</span>
                  <label className="greeting-field greeting-volume"><span>{uiText('Lautstärke', 'Volume')} <output>{profile.volume}%</output></span><input type="range" aria-label={uiText('Lautstärke', 'Volume')} min="0" max="100" value={profile.volume} onChange={e => patch({ volume: Number(e.target.value) })} /></label>
                </section>

                <section className="greeting-media" aria-labelledby="greeting-gif-heading">
                  <h4 id="greeting-gif-heading"><Image size={20} aria-hidden="true" />GIF</h4>
                  <p>{uiText('Zeige eine Animation im Begrüßungs-Widget.', 'Show an animation in the Greetings widget.')}</p>
                  <label className="greeting-toggle"><input type="checkbox" disabled={!profile.gifUrl} checked={profile.gifEnabled} onChange={e => patch({ gifEnabled: e.target.checked })} /><span>{uiText('GIF aktivieren', 'Enable GIF')}</span></label>
                  <label className="greeting-upload">{profile.gifUrl ? uiText('GIF ersetzen', 'Replace GIF') : uiText('GIF hochladen', 'Upload GIF')}<input type="file" accept=".gif" onChange={e => { void upload(e.target.files?.[0], 'gif'); e.target.value = ''; }} /><small>{uiText('Animiertes GIF · maximal 8 MB', 'Animated GIF · max 8 MB')}</small></label>
                  <span className="greeting-file-state">{profile.gifUrl ? uiText('GIF hinterlegt', 'GIF uploaded') : uiText('Noch kein GIF hinterlegt', 'No GIF uploaded yet')}</span>
                  <label className="greeting-field">{uiText('Begrüßungsdauer', 'Greeting duration')} <span className="greeting-duration"><input type="number" min="1" max="30" value={profile.seconds} onChange={e => patch({ seconds: Number(e.target.value) })} />{uiText('Sekunden', 'seconds')}</span></label>
                </section>
              </div>

              <section className="greeting-chat greeting-media" aria-labelledby="greeting-chat-heading">
                <header>
                  <div>
                    <h4 id="greeting-chat-heading"><MessageSquare size={20} aria-hidden="true" />{uiText('Nachricht im Chat', 'Chat Message')}</h4>
                    <p>{uiText('Begrüße die Person einmal pro Stream bei ihrer ersten Nachricht. Funktioniert auch ohne OBS.', 'Greet the viewer once per stream on their first message. Works without OBS.')}</p>
                  </div>
                  <label className="greeting-toggle"><input type="checkbox" checked={profile.chatEnabled === true} onChange={e => patch({ chatEnabled: e.target.checked })} /><span>{uiText('Chat-Begrüßung aktivieren', 'Enable chat greeting')}</span></label>
                </header>
                <label className="greeting-field">
                  {uiText('Begrüßungstext', 'Greeting text')}
                  <textarea aria-label={uiText('Begrüßungstext', 'Greeting text')} rows={3} maxLength={250} value={profile.chatMessage || ''} aria-describedby="greeting-chat-help" placeholder={uiText('Willkommen {user}, schön, dass du da bist!', 'Welcome {user}, great to see you!')} onChange={e => patch({ chatMessage: e.target.value })} />
                </label>
                <div className="greeting-chat-help" id="greeting-chat-help">
                  <span>{uiText('Platzhalter:', 'Placeholders:')} <code>{'{user}'}</code> = @Login · <code>{'{name}'}</code> = {uiText('Anzeigename', 'Display name')}</span>
                  <span>{(profile.chatMessage || '').length}/250 {uiText('Zeichen', 'chars')}</span>
                </div>
                {profile.chatEnabled && !profile.chatMessage?.trim() && <p className="greeting-warning">{uiText('Gib einen Begrüßungstext ein, bevor du speicherst.', 'Enter a greeting message before saving.')}</p>}
                <div className="greeting-chat-example"><span>{uiText('Textvorschau · wird nicht gesendet', 'Text preview · not sent')}</span><p>{formatGreetingChat(profile) || uiText('Dein Begrüßungstext erscheint hier.', 'Your greeting message will appear here.')}</p></div>
              </section>

              <section className="greeting-preview-panel" aria-label={uiText('Lokale Vorschau', 'Local Preview')}>
                <header>
                  <div><h4>{uiText('Sound- und GIF-Vorschau', 'Sound & GIF Preview')}</h4><p>{uiText('Medien nur hier abspielen. Der Chattext wird beim Test nicht gesendet.', 'Plays media locally only. Chat text is not sent during testing.')}</p></div>
                  {preview
                    ? <button type="button" onClick={() => setPreview(null)}><Square size={15} aria-hidden="true" />{uiText('Stoppen', 'Stop')}</button>
                    : <button type="button" disabled={!profile.soundEnabled && !profile.gifEnabled} onClick={() => setPreview({ profile: structuredClone(profile), until: Date.now() + profile.seconds * 1000, id: crypto.randomUUID() })}><Play size={15} aria-hidden="true" />{uiText('Vorschau testen', 'Test preview')}</button>}
                </header>
                <div className="greeting-preview-stage">
                  {preview ? (
                    <>
                      <GreetingPlayback key={preview.id} profile={preview.profile} until={preview.until} onDone={() => setPreview(null)} onError={() => setNote(uiText('Eine Vorschau-Datei konnte nicht abgespielt werden. Datei und Browser-Audiofreigabe prüfen.', 'Could not play preview file. Check the file and browser audio permissions.'))} />
                      {!preview.profile.gifEnabled && <span><Volume2 size={28} aria-hidden="true" />{uiText('Sound-Vorschau läuft …', 'Playing sound preview …')}</span>}
                    </>
                  ) : (
                    <span><Bell size={28} aria-hidden="true" />{profile.soundEnabled || profile.gifEnabled ? uiText('Bereit für deine Vorschau', 'Ready to preview') : uiText('Aktiviere Sound oder GIF, um die Begrüßung zu testen.', 'Enable sound or GIF to test this greeting.')}</span>
                  )}
                </div>
              </section>

              <footer className="greeting-profile-footer">
                <small>Twitch ID: {profile.userId}</small>
                <button type="button" className="greeting-delete" onClick={() => { if (window.confirm(uiText(`${profile.name} wirklich entfernen?`, `Remove ${profile.name}?`))) { setSettings(current => ({ ...current, profiles: current.profiles.filter(p => p.userId !== selected) })); setSelected(''); setPreview(null); } }}>
                  <Trash2 size={15} aria-hidden="true" />{uiText('Person entfernen', 'Remove viewer')}
                </button>
              </footer>
            </section>
          ) : (
            <div className="greeting-empty">
              <Users size={36} aria-hidden="true" />
              <h3>{settings.profiles.length ? uiText('Person auswählen', 'Select a viewer') : uiText('Dein Chat. Deine Begrüßungen.', 'Your Chat. Your Greetings.')}</h3>
              <p>{settings.profiles.length ? uiText('Wähle links eine Person, um Sound und GIF anzupassen.', 'Select a viewer on the left to customize sound and GIF.') : uiText('Füge links eine Person hinzu und gestalte ihren persönlichen Empfang mit Sound, GIF und einem Chattext.', 'Add a viewer on the left and customize their personal welcome with sound, GIF, and a chat message.')}</p>
            </div>
          )}
        </div>

        <footer className="greeting-savebar">
          <div>
            <strong>{!saved.current ? uiText('Einstellungen nicht geladen', 'Settings not loaded') : busy ? uiText('Wird verarbeitet …', 'Processing …') : dirty ? uiText('Ungespeicherte Änderungen', 'Unsaved changes') : uiText('Alles gespeichert', 'All changes saved')}</strong>
            <span>{uiText('Sound, GIF und Chattext lassen sich getrennt aktivieren.', 'Sound, GIF, and chat message can be enabled independently.')}</span>
          </div>
          <button type="button" className="greeting-primary" disabled={!dirty} onClick={() => void save()}><Save size={16} aria-hidden="true" />{busy ? uiText('Bitte warten …', 'Please wait …') : uiText('Änderungen speichern', 'Save changes')}</button>
        </footer>
      </fieldset>
    </section>
  );
}
