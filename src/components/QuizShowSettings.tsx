import { useState } from 'react';
import { apiFetch } from '../apiClient.ts';
import { DEFAULT_QUIZ_SHOW, QUIZ_SOUNDS, type QuizShowSettings as Settings, type QuizSound } from '../quizShow.ts';
import { uiText } from '../translations.ts';
import { playQuizSound } from './QuizAudio.tsx';

export function QuizShowSettings({ value, onChange }: { value?: Settings; onChange: (value: Settings) => void }) {
  const settings = value || DEFAULT_QUIZ_SHOW;
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);

  const labels: Record<QuizSound, string> = {
    question: uiText('Fragenstart', 'Question start'),
    countdown: uiText('Letzte Sekunden', 'Final seconds'),
    reveal: uiText('Auflösung', 'Reveal'),
    success: uiText('Runde gewonnen', 'Round won'),
    failure: uiText('Keine richtige Antwort', 'No correct answer'),
    joker: uiText('Joker', 'Lifeline'),
    complete: uiText('Leiter abgeschlossen', 'Ladder complete')
  };

  const upload = async (kind: QuizSound, file: File) => {
    setUploading(true);
    setError('');
    try {
      if (file.size > 5 * 1024 * 1024) throw Error(uiText('Maximal 5 MB pro Sound.', 'Maximum 5 MB per sound.'));
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(Error(uiText('Datei konnte nicht gelesen werden.', 'Could not read file.')));
        reader.readAsDataURL(file);
      });
      const response = await apiFetch('/api/v1/greetings/media', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'sound', dataUrl })
      });
      const data = await response.json();
      if (!response.ok) throw Error(data.error || uiText('Upload fehlgeschlagen.', 'Upload failed.'));
      onChange({ ...settings, sounds: { ...settings.sounds, [kind]: data.url } });
    } catch (e) {
      setError(e instanceof Error ? e.message : uiText('Upload fehlgeschlagen.', 'Upload failed.'));
    } finally {
      setUploading(false);
    }
  };

  return (
    <section className="quiz-settings">
      <h3>{uiText('Quizshow', 'Quiz Show')}</h3>
      <label>
        <input
          type="checkbox"
          checked={settings.enabled}
          onChange={e => onChange({ ...settings, enabled: e.target.checked, design: e.target.checked ? 'show' : settings.design })}
        />{' '}
        {uiText('Quizshow-Modus aktivieren', 'Enable Quiz Show mode')}
      </label>
      <p className="game-help">{uiText('Fragen mit vier Antworten · persönliche Punkte wie bisher.', 'Four-choice questions · personal scores as before.')}</p>
      <label>
        {uiText('Overlay-Design', 'Overlay design')}
        <select value={settings.design} onChange={e => onChange({ ...settings, design: e.target.value as Settings['design'] })}>
          <option value="classic">{uiText('Klassisch', 'Classic')}</option>
          <option value="show">{uiText('Quizshow', 'Quiz Show')}</option>
        </select>
      </label>
      <label>
        {uiText('Lautstärke', 'Volume')} {settings.volume}%
        <input type="range" min="0" max="100" value={settings.volume} onChange={e => onChange({ ...settings, volume: Number(e.target.value) })} />
      </label>
      <label>
        <input type="checkbox" checked={settings.muted} onChange={e => onChange({ ...settings, muted: e.target.checked })} />{' '}
        {uiText('Stumm', 'Muted')}
      </label>
      {error && <p role="alert">{error}</p>}
      {QUIZ_SOUNDS.map(kind => (
        <div className="quiz-sound-row" key={kind}>
          <strong>{labels[kind]}</strong>
          <button type="button" onClick={() => void playQuizSound(kind, settings).catch(() => setError(uiText('Audio konnte nicht abgespielt werden.', 'Could not play audio.')))}>
            {uiText('Anhören', 'Preview')}
          </button>
          <label>
            {uiText('MP3, WAV oder OGG', 'MP3, WAV or OGG')}
            <input type="file" accept=".mp3,.wav,.ogg" disabled={uploading} onChange={e => { const file = e.target.files?.[0]; if (file) void upload(kind, file); e.target.value = ''; }} />
          </label>
          <button
            type="button"
            disabled={!settings.sounds[kind]}
            onClick={() => { const sounds = { ...settings.sounds }; delete sounds[kind]; onChange({ ...settings, sounds }); }}
          >
            {uiText('Standard', 'Default')}
          </button>
        </div>
      ))}
    </section>
  );
}
