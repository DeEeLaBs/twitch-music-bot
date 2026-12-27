import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '../apiClient.ts';
import { uiText } from '../translations.ts';
import { validateWheelFields, type WheelField, type WheelSnapshot } from '../wheel.ts';
import { WheelFace } from './WheelWidget.tsx';

async function request(action = '', body?: unknown): Promise<WheelSnapshot> {
  const response = await apiFetch(
    '/api/v1/wheel' + (action ? '/' + action : ''),
    body === undefined
      ? { signal: AbortSignal.timeout(8000) }
      : { signal: AbortSignal.timeout(8000), method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
  );
  const data = await response.json();
  if (!response.ok) throw Error(data.error || uiText('Glücksrad-Anfrage fehlgeschlagen.', 'Prize wheel request failed.'));
  return data;
}

export function WheelStudio() {
  const [state, setState] = useState<WheelSnapshot | null>(null);
  const [fields, setFields] = useState<WheelField[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const saved = useRef('');
  const dirty = JSON.stringify(fields) !== saved.current;
  const locked = state?.phase === 'spinning' || state?.phase === 'result';

  useEffect(() => {
    let stopped = false, polling = false;
    const refresh = () => {
      if (polling) return;
      polling = true;
      return request()
        .then(s => {
          if (stopped) return;
          setState(s);
          if (!saved.current) {
            setFields(s.fields);
            saved.current = JSON.stringify(s.fields);
          }
        })
        .catch(() => {
          if (!stopped) setNote(uiText('Status nicht erreichbar. Bitte erneut versuchen.', 'Status unreachable. Please try again.'));
        })
        .finally(() => {
          polling = false;
        });
    };
    void refresh();
    const timer = setInterval(refresh, 500);
    return () => { stopped = true; clearInterval(timer); };
  }, []);

  useEffect(() => {
    if (!dirty || !saved.current) return;
    const before = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    const leave = (e: Event) => { if (!confirm(uiText('Ungespeicherte Glücksrad-Felder verwerfen?', 'Discard unsaved prize wheel segments?'))) e.preventDefault(); };
    window.addEventListener('beforeunload', before);
    window.addEventListener('overlay:before-leave', leave);
    return () => {
      window.removeEventListener('beforeunload', before);
      window.removeEventListener('overlay:before-leave', leave);
    };
  }, [dirty]);

  const act = async (action: string) => {
    setBusy(true);
    setNote('');
    try {
      const next = await request(action, action === 'configure' ? { fields } : action === 'spin' ? { operationId: state?.operationId } : {});
      setState(next);
      if (action === 'configure') {
        setFields(next.fields);
        saved.current = JSON.stringify(next.fields);
        setNote(uiText('Radfelder gespeichert.', 'Wheel segments saved.'));
      }
    } catch (e) {
      setNote(e instanceof Error ? e.message : uiText('Aktion fehlgeschlagen.', 'Action failed.'));
    } finally {
      setBusy(false);
    }
  };

  const update = (i: number, patch: Partial<WheelField>) => setFields(current => current.map((f, j) => (i === j ? { ...f, ...patch } : f)));
  const move = (i: number, delta: number) => setFields(current => { const next = [...current]; [next[i], next[i + delta]] = [next[i + delta], next[i]]; return next; });
  let valid = true;
  try { validateWheelFields(fields); } catch { valid = false; }

  const phaseLabels = {
    hidden: uiText('Ausgeblendet', 'Hidden'),
    ready: uiText('Bereit', 'Ready'),
    spinning: uiText('Dreht sich', 'Spinning'),
    result: uiText('Ergebnis', 'Result')
  };

  return (
    <section className="wheel-studio">
      <header>
        <span className="greeting-eyebrow">{uiText('STREAM · INTERAKTION', 'STREAM · INTERACTION')}</span>
        <h2>{uiText('Glücksrad', 'Prize Wheel')}</h2>
        <p>{uiText('Deine Felder, faire Chancen. Ein gemeinsames Rad für alle Overlays.', 'Your segments, fair odds. One shared wheel across all overlays.')}</p>
      </header>
      {(note || state?.storageError) && <p role="status" className="greeting-notice">{note || state?.storageError}</p>}
      <div className="wheel-workspace">
        <div className="wheel-settings">
          <h3>{uiText('Radfelder', 'Wheel Segments')} <small>{fields.length}/30 · {uiText('gleiche Gewinnchance', 'equal odds')}</small></h3>
          <fieldset disabled={!state || busy || locked}>
            {fields.map((f, i) => (
              <div className="wheel-field" key={f.id}>
                <span>{i + 1}</span>
                <input type="color" aria-label={uiText(`Farbe Feld ${i + 1}`, `Segment ${i + 1} color`)} value={f.color} onChange={e => update(i, { color: e.target.value })} />
                <input aria-label={uiText(`Text Feld ${i + 1}`, `Segment ${i + 1} text`)} maxLength={80} value={f.text} onChange={e => update(i, { text: e.target.value })} />
                <button aria-label={uiText(`Feld ${i + 1} nach oben`, `Move segment ${i + 1} up`)} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                <button aria-label={uiText(`Feld ${i + 1} nach unten`, `Move segment ${i + 1} down`)} disabled={i === fields.length - 1} onClick={() => move(i, 1)}>↓</button>
                <button aria-label={uiText(`Feld ${i + 1} entfernen`, `Remove segment ${i + 1}`)} onClick={() => setFields(fields.filter(x => x.id !== f.id))}>×</button>
              </div>
            ))}
            <div className="wheel-actions">
              <button disabled={fields.length >= 30} onClick={() => setFields([...fields, { id: crypto.randomUUID(), text: uiText('Neues Feld', 'New segment'), color: '#9333ea' }])}>
                {uiText('+ Feld hinzufügen', '+ Add segment')}
              </button>
              <button className="is-primary" disabled={!dirty || !valid} onClick={() => void act('configure')}>
                {uiText('Felder speichern', 'Save segments')}
              </button>
            </div>
          </fieldset>
          <p className="wheel-help">
            {uiText(
              'Füge im Overlay-Designer das Widget „Glücksrad“ hinzu. Alle eingebundenen OBS-Quellen zeigen dieselbe Drehung. Das Ergebnis bleibt fünf Sekunden sichtbar.',
              'Add the “Prize Wheel” widget in the Overlay Designer. All connected OBS sources show the same spin. The result stays visible for five seconds.'
            )}
          </p>
        </div>
        <aside className="wheel-control">
          <h3>{uiText('Vorschau & Steuerung', 'Preview & Controls')}</h3>
          <div className="wheel-preview">
            <WheelFace
              state={{
                fields: valid ? fields : [{ id: 'a', text: uiText('Feld 1', 'Segment 1'), color: '#9333ea' }, { id: 'b', text: uiText('Feld 2', 'Segment 2'), color: '#0891b2' }],
                phase: 'ready',
                operationId: 'preview',
                winner: null,
                startedAt: 0,
                duration: 6000,
                serverNow: 0,
                storageError: ''
              }}
              now={0}
            />
            <span>{uiText('Designvorschau · keine Auslosung', 'Design preview · no draw')}</span>
          </div>
          <p role="status">Status: {state ? phaseLabels[state.phase] : uiText('Wird geladen …', 'Loading …')}</p>
          {state?.lastResult && <p>{uiText('Letztes Ergebnis:', 'Last result:')} <strong>{state.lastResult}</strong></p>}
          <div className="wheel-actions">
            <button disabled={!state || busy || locked || dirty || !!state.storageError || state.phase !== 'hidden'} onClick={() => void act('show')}>
              {uiText('Einblenden', 'Show')}
            </button>
            <button className="is-primary" disabled={!state || busy || dirty || state.phase !== 'ready'} onClick={() => void act('spin')}>
              {uiText('Drehen', 'Spin')}
            </button>
            <button disabled={!state || busy || state.phase === 'spinning' || state.phase === 'hidden'} onClick={() => void act('hide')}>
              {uiText('Ausblenden', 'Hide')}
            </button>
          </div>
          {dirty && <p className="wheel-help">{uiText('Speichere deine Änderungen vor dem Einblenden.', 'Save your changes before showing the wheel.')}</p>}
        </aside>
      </div>
    </section>
  );
}
