import { QuizShowSettings } from './QuizShowSettings.tsx';
import { OverlayAutosave, type AutosaveStatus } from '../overlayAutosave.ts';
import { useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch } from '../apiClient.ts';
import { GAME_LABELS, validateGames, type GameKind, type GameSettings, type GameSnapshot, type GameStatus } from '../chatGames.ts';
import { uiText } from '../translations.ts';
import { GameContentEditor } from './GameContentEditor.tsx';
import { GameDisplay, GAME_PREVIEW, gamePreview } from './GamesWidget.tsx';

async function request(action: 'read', body?: unknown): Promise<GameSnapshot>;
async function request(action: string, body?: unknown): Promise<GameStatus>;
async function request(action: string, body: unknown = {}): Promise<GameStatus> {
  const response = await apiFetch('/api/v1/games/' + action, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000)
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error || uiText('Spielanfrage fehlgeschlagen.', 'Game request failed.'));
  return data;
}

export function GamesStudio() {
  const [state, setState] = useState<GameStatus | null>(null);
  const [settings, setSettings] = useState<GameSettings>({ seconds: 30, minimum: 1, maximum: 100, quizzes: [], words: [], adventures: [] });
  const [kind, setKind] = useState<GameKind>('quiz');
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [wordPreviewMistakes, setWordPreviewMistakes] = useState(5);
  const saver = useRef<OverlayAutosave<GameSettings> | null>(null);
  const [saveStatus, setSaveStatus] = useState<AutosaveStatus>({ state: 'saved', dirty: false });
  const version = useRef(0);
  const roundActive = !!state?.round;

  const gameLabel = (k: GameKind) => ({
    quiz: GAME_LABELS.quiz,
    number: uiText(GAME_LABELS.number, 'Number Guess'),
    word: uiText(GAME_LABELS.word, 'Word Guess'),
    adventure: uiText(GAME_LABELS.adventure, 'Chat Adventure')
  }[k]);

  const validation = useMemo(() => {
    try { validateGames(settings); return ''; }
    catch (e) { return e instanceof Error ? e.message : uiText('Ungültige Einstellungen.', 'Invalid settings.'); }
  }, [settings]);

  const dirty = !!state && (saveStatus.dirty || !!validation);

  useEffect(() => {
    let stopped = false, polling = false;
    const poll = async () => {
      if (polling) return;
      polling = true;
      const current = version.current;
      try {
        const initial = saver.current ? null : await request('read');
        const next = initial ?? await request('status');
        if (stopped || current !== version.current) return;
        setState(next);
        if (initial) {
          setSettings(initial.settings);
          saver.current = new OverlayAutosave(initial.settings, async draft => {
            version.current++;
            try {
              const saved = await request('configure', { settings: draft });
              if (!stopped) setState(saved);
            } finally { version.current++; }
          }, setSaveStatus, 0);
        }
      } catch {
        if (!stopped) setNote(uiText('Spielstatus nicht erreichbar. Verbindung prüfen.', 'Game status unreachable. Check connection.'));
      } finally {
        polling = false;
      }
    };
    void poll();
    const timer = setInterval(poll, 1000);
    return () => { stopped = true; clearInterval(timer); saver.current?.stop(); saver.current = null; };
  }, []);

  useEffect(() => {
    if (!saver.current || validation || roundActive) return;
    saver.current.update(settings);
  }, [settings, validation, roundActive]);

  useEffect(() => {
    if (!dirty) return;
    const leave = (event: Event) => {
      if (validation) {
        if (!confirm(uiText('Ungültige Spielinhalte verwerfen?', 'Discard invalid game content?'))) event.preventDefault();
        return;
      }
      const navigation = event as CustomEvent<{ waitUntil: (task: Promise<void>) => void }>;
      const save = saver.current?.flush();
      if (save) navigation.detail.waitUntil(save);
    };
    const unload = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('overlay:before-leave', leave);
    window.addEventListener('beforeunload', unload);
    return () => { window.removeEventListener('overlay:before-leave', leave); window.removeEventListener('beforeunload', unload); };
  }, [dirty, validation]);

  const act = async (action: string, body: unknown) => {
    setBusy(true); version.current++; setNote('');
    try { setState(await request(action, body)); }
    catch (e) { setNote(e instanceof Error ? e.message : uiText('Spielaktion fehlgeschlagen.', 'Game action failed.')); }
    finally { version.current++; setBusy(false); }
  };

  const control = (action: string, choice?: number) => void act('control', { action, choice, roundId: state?.round?.id, step: state?.round?.steps });
  const defaultCategory = uiText('Allgemein', 'General');
  const contents = kind === 'quiz'
    ? settings.quizzes.filter(q => !settings.quizCategory || (q.category || defaultCategory) === settings.quizCategory).map(q => ({ id: q.id, label: q.question }))
    : kind === 'word'
      ? settings.words.map(w => ({ id: w.id, label: w.word }))
      : kind === 'adventure'
        ? settings.adventures.map(a => ({ id: a.id, label: a.name }))
        : [];
  const selectedId = contents.some(c => c.id === selected) ? selected : contents[0]?.id;
  const r = state?.round;

  const rules: Record<GameKind, string> = {
    quiz: uiText('Eine Antwort pro Person. Jede richtige Antwort erhält 10 Punkte nach der Auswertung.', 'One answer per viewer. Every correct answer earns 10 points after evaluation.'),
    number: uiText('Ganze Zahl im eingestellten Bereich raten. Erste richtige Antwort: 10 Punkte. Maximal ein Tipp alle zwei Sekunden.', 'Guess a whole number in the configured range. First correct guess earns 10 points. Cooldown: 2 seconds per viewer.'),
    word: uiText('Gemeinsam Galgenraten: !play A oder !play <Wort>. Acht Fehlversuche; Wiederholungen kosten nichts. Hinweis ab drei übrigen Versuchen. Wer das Wort vollständig löst, erhält 10 Punkte.', 'Co-op word guessing: !play A or !play <word>. Eight mistakes allowed; repeats are free. Hint appears with 3 tries left. Solving the full word earns 10 points.'),
    adventure: uiText('Eine Stimme je Person und Entscheidung; Änderungen sind möglich. Mehrheit entscheidet, Gleichstände werden ausgelost. Keine individuellen Punkte.', 'One vote per viewer per decision; vote changes allowed. Majority wins, ties are broken randomly. No individual points.')
  };
  const command = { quiz: '!quiz', number: '!zahlenraten', word: '!wortraten', adventure: '!abenteuer' }[kind];
  const subtitles: Record<GameKind, string> = {
    quiz: uiText('Fragen & Antworten', 'Questions & Answers'),
    number: uiText('Zahl finden', 'Find the number'),
    word: uiText('Wörter & Hinweise', 'Words & Hints'),
    adventure: uiText('Gemeinsam entscheiden', 'Decide together')
  };

  return (
    <section className="games-studio games-compact">
      <header className="games-heading">
        <h2>{uiText('Chat-Spiele', 'Chat Games')}</h2>
        <span role="status">{!state ? uiText('Laden …', 'Loading …') : saveStatus.state === 'error' ? saveStatus.error : dirty ? uiText('Wird gespeichert …', 'Saving …') : uiText('Gespeichert', 'Saved')}</span>
      </header>
      <nav className="games-picker" aria-label={uiText('Spiel auswählen', 'Select game')}>
        {(Object.keys(GAME_LABELS) as GameKind[]).map(k => (
          <button key={k} aria-pressed={kind === k} onClick={() => { setKind(k); setSelected(''); }}>
            <strong>{gameLabel(k)}</strong>
            <small>{subtitles[k]}</small>
          </button>
        ))}
      </nav>
      {(note || state?.storageError) && <p role="alert" className="greeting-notice">{note || state?.storageError}</p>}
      <div className="games-layout">
        <div className="games-main">
          <section className="games-card game-launch">
            <header><h3>{gameLabel(kind)}</h3><code>{command}</code></header>
            <p className="game-help">{rules[kind]}</p>
            {kind === 'quiz' && (
              <label>
                {uiText('Spielkategorie', 'Game category')}
                <select disabled={!!r || busy} value={settings.quizCategory || ''} onChange={e => setSettings({ ...settings, quizCategory: e.target.value })}>
                  <option value="">{uiText('Alle Kategorien', 'All categories')}</option>
                  {[...new Set(settings.quizzes.map(q => q.category || defaultCategory))].sort().map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
            )}
            <div className="game-launch-row">
              {contents.length > 0 && (
                <label>
                  {kind === 'quiz' && settings.quizShow?.enabled ? uiText('Frage wird automatisch ausgelost', 'Question is drawn automatically') : uiText('Inhalt', 'Content')}
                  <select disabled={!!r || busy || (kind === 'quiz' && settings.quizShow?.enabled)} value={selectedId} onChange={e => setSelected(e.target.value)}>
                    {contents.map(c => <option value={c.id} key={c.id}>{c.label}</option>)}
                  </select>
                </label>
              )}
              <button className="is-primary" disabled={!state || busy || !!r || dirty || !!validation || !!state.storageError} onClick={() => void act('start', { kind, contentId: selectedId, startToken: state?.startToken })}>
                {uiText('Runde starten', 'Start round')}
              </button>
            </div>
            {r && <p className="game-help">{uiText('Aktiv:', 'Active:')} {gameLabel(r.kind)} · {r.phase === 'running' ? uiText('Antwortphase', 'Answering') : r.phase === 'result' ? uiText('Ergebnis', 'Result') : r.phase === 'paused' ? uiText('Pausiert', 'Paused') : uiText('Auswertung', 'Evaluating')}</p>}
          </section>

          <section className="games-card game-live">
            <header><h3>{r ? uiText('Laufende Runde', 'Active Round') : uiText('Vorschau', 'Preview')}</h3>{r && <span>{gameLabel(r.kind)}</span>}</header>
            {!r && kind === 'word' && (
              <label>
                {uiText('Vorschau · Fehlversuche', 'Preview · Mistakes')}
                <select value={wordPreviewMistakes} onChange={e => setWordPreviewMistakes(Number(e.target.value))}>
                  {Array.from({ length: 8 }, (_, i) => <option key={i} value={i}>{i} {uiText('Fehler', 'mistakes')} · {8 - i} {uiText('übrig', 'left')}</option>)}
                </select>
              </label>
            )}
            <div className="game-preview-frame">
              <GameDisplay
                output={r ? state! : { ...GAME_PREVIEW, ...(kind === 'quiz' ? { quizShow: { level: 0, used: [], jokers: [], design: settings.quizShow?.design || 'classic', sound: settings.quizShow! } } : {}), round: gamePreview(kind, wordPreviewMistakes).round }}
                now={r ? state!.serverNow : 0}
              />
            </div>
            {r && (
              <div className="game-actions">
                <button className="is-primary" disabled={busy || r.phase === 'result'} onClick={() => control('finish')}>
                  {r.phase === 'settling' ? uiText('Speichern erneut versuchen', 'Retry save') : uiText('Auswerten', 'Finish')}
                </button>
                {r.kind === 'adventure' && (
                  <button disabled={busy || !['running', 'paused'].includes(r.phase)} onClick={() => control(r.phase === 'paused' ? 'resume' : 'pause')}>
                    {r.phase === 'paused' ? uiText('Fortsetzen', 'Resume') : uiText('Pause', 'Pause')}
                  </button>
                )}
                <button disabled={busy || r.phase === 'result'} onClick={() => { if (confirm(uiText('Runde ohne weitere Punktevergabe abbrechen?', 'Cancel round without awarding points?'))) control('cancel'); }}>
                  {uiText('Abbrechen', 'Cancel')}
                </button>
              </div>
            )}
            {(kind === 'quiz' || r?.kind === 'quiz') && (
              <div className="game-joker-controls">
                <span>{uiText('Joker', 'Lifelines')}</span>
                {(['fifty', 'time', 'swap'] as const).map((joker, index) => (
                  <button key={joker} disabled={busy || !settings.quizShow?.enabled || r?.kind !== 'quiz' || r.phase !== 'running' || state!.serverNow >= r.deadline || state?.quizShow?.jokers.includes(joker)} onClick={() => control(joker)}>
                    {['50:50', uiText('+30 Sekunden', '+30 seconds'), uiText('Fragenwechsel', 'Swap question')][index]}
                    {state?.quizShow?.jokers.includes(joker) ? uiText(' · verbraucht', ' · used') : ''}
                  </button>
                ))}
                <button disabled={busy || !!r} onClick={() => { if (confirm(uiText('Alle Joker zurücksetzen?', 'Reset all lifelines?'))) control('reset-show'); }}>
                  {uiText('Zurücksetzen', 'Reset')}
                </button>
              </div>
            )}
            {r?.kind === 'adventure' && r.phase === 'paused' && (
              <div className="game-actions">{r.choices.map((c, i) => <button key={i} disabled={busy} onClick={() => control('choose', i + 1)}>{i + 1}: {c}</button>)}</div>
            )}
            <p className="game-help"><code>!play &lt;{uiText('Antwort', 'answer')}&gt;</code> · <code>!points</code> · <code>!points top</code></p>
          </section>

          <section className="games-card game-settings">
            <h3>{gameLabel(kind)} {uiText('einstellen', 'settings')}</h3>
            <fieldset disabled={!state || busy || !!r}>
              <div className="game-form-row">
                <label>{uiText('Rundenzeit (Sekunden)', 'Round duration (seconds)')}<input type="number" min={10} max={300} value={settings.seconds} onChange={e => setSettings({ ...settings, seconds: Number(e.target.value) })} /></label>
                {kind === 'number' && (
                  <>
                    <label>{uiText('Kleinste Zahl', 'Minimum number')}<input type="number" min={1} max={9999} value={settings.minimum} onChange={e => setSettings({ ...settings, minimum: Number(e.target.value) })} /></label>
                    <label>{uiText('Größte Zahl', 'Maximum number')}<input type="number" min={2} max={10000} value={settings.maximum} onChange={e => setSettings({ ...settings, maximum: Number(e.target.value) })} /></label>
                  </>
                )}
              </div>
              {kind === 'quiz' && <details className="game-design-settings"><summary>{uiText('Design & Sounds', 'Design & Sounds')}</summary><QuizShowSettings value={settings.quizShow} onChange={quizShow => setSettings({ ...settings, quizShow })} /></details>}
              {kind !== 'number' && <GameContentEditor key={kind} kind={kind} value={settings} onChange={setSettings} />}
              {validation && <p role="alert" className="game-validation">{validation}</p>}
              {saveStatus.state === 'error' && <button onClick={() => void saver.current?.flush().catch(() => {})}>{uiText('Speichern erneut versuchen', 'Retry save')}</button>}
            </fieldset>
            {r && <p className="game-help">{uiText('Einstellungen nach Ende der laufenden Runde verfügbar.', 'Settings available after the current round ends.')}</p>}
          </section>
        </div>

        <aside className="games-card games-leaders">
          <h3>{uiText('Rangliste', 'Leaderboard')}</h3>
          <p className="game-help">{uiText('Gesamtpunkte · alle Spiele', 'Total points · all games')}</p>
          {state?.leaders.length ? (
            <ol>{state.leaders.map((p, i) => <li key={p.id}><span>{i + 1}</span><strong>{p.name}</strong><b>{p.points}</b></li>)}</ol>
          ) : (
            <p className="game-help">{uiText('Noch keine Punkte.', 'No points yet.')}</p>
          )}
        </aside>
      </div>
    </section>
  );
}
