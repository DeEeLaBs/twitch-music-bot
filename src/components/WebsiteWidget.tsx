import { useEffect, useId, useState, type CSSProperties } from 'react';
import { DEFAULT_WEBSITE_VIEWPORT, MAX_WEBSITE_URL_LENGTH, WEBSITE_VIEWPORT_MIN, WEBSITE_VIEWPORT_MAX, normalizeWebsiteOpacity, normalizeWebsiteUrl, normalizeWebsiteViewport, type WebsiteViewport } from '../websiteUrl.ts';

type Language = 'de' | 'en';

export function WebsiteFields({ value, visible, viewport, opacity = 100, language, onSave, onViewport, onOpacity, onPreview }: {
  value: string;
  visible: boolean;
  viewport?: WebsiteViewport;
  opacity?: number;
  language: Language;
  onSave: (url: string) => void;
  onViewport: (viewport?: WebsiteViewport) => void;
  onOpacity: (opacity: number) => void;
  onPreview: (url: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  const [invalid, setInvalid] = useState(false);
  useEffect(() => { setDraft(value); setInvalid(false); }, [value]);
  const hint = useId();
  const error = useId();
  const url = normalizeWebsiteUrl(draft);
  const de = language === 'de';
  const commit = () => {
    const rejected = Boolean(draft.trim() && !url);
    setInvalid(rejected);
    if (!rejected && url !== value) onSave(url);
  };
  return <div className="canvas-panel">
    <label className="canvas-field">
      {de ? 'Website-URL' : 'Website URL'}
      <input type="url" value={draft} maxLength={MAX_WEBSITE_URL_LENGTH} placeholder="https://example.com"
        aria-invalid={invalid} aria-describedby={invalid ? `${hint} ${error}` : hint}
        onChange={event => { setDraft(event.target.value); setInvalid(false); }}
        onBlur={commit} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); commit(); } }} />
    </label>
    {invalid && <p className="canvas-note" id={error} role="alert">{de ? 'Gib eine öffentliche HTTPS-Adresse ohne Zugangsdaten ein.' : 'Enter a public HTTPS address without credentials.'}</p>}
    <label className="canvas-field">
      {de ? 'Website-Auflösung' : 'Website resolution'}
      <select value={viewport ? 'custom' : 'auto'} onChange={event => onViewport(event.target.value === 'custom' ? DEFAULT_WEBSITE_VIEWPORT : undefined)}>
        <option value="auto">{de ? 'Ebenengröße verwenden' : 'Use layer size'}</option>
        <option value="custom">{de ? 'Eigene Auflösung' : 'Custom resolution'}</option>
      </select>
    </label>
    {viewport && <div className="website-resolution-fields">
      {(['width', 'height'] as const).map(axis => (
        <label className="canvas-field" key={axis}>
          {axis === 'width' ? (de ? 'Breite (px)' : 'Width (px)') : (de ? 'Höhe (px)' : 'Height (px)')}
          <input key={viewport[axis]} type="number" defaultValue={viewport[axis]} min={WEBSITE_VIEWPORT_MIN} max={WEBSITE_VIEWPORT_MAX}
            onBlur={event => {
              const next = normalizeWebsiteViewport({ ...viewport, [axis]: event.currentTarget.valueAsNumber });
              event.currentTarget.value = String(next?.[axis] ?? viewport[axis]);
              if (next && next[axis] !== viewport[axis]) onViewport(next);
            }}
            onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); } }} />
        </label>
      ))}
    </div>}
    <label className="canvas-field">
      <span>{de ? 'Deckkraft' : 'Opacity'} <output>{opacity} %</output></span>
      <input type="range" min={0} max={100} value={opacity} aria-valuetext={`${opacity} %`}
        onChange={event => onOpacity(event.currentTarget.valueAsNumber)} />
    </label>
    <button type="button" className="canvas-upload" disabled={!url || !visible} onClick={() => { commit(); onPreview(url); }}>
      {de ? 'Vorschau laden' : 'Load preview'}
    </button>
    <p className="canvas-note" id={hint}>{de ? 'Manche Websites blockieren die Einbettung. Blende die Ebene ein, um die Vorschau zu laden.' : 'Some websites block embedding. Show the layer to load its preview.'}</p>
  </div>;
}

export function WebsiteWidget({ url, visible, editor, previewUrl, language, viewport, frame, opacity }: {
  url: string; visible: boolean; editor: boolean; previewUrl?: string; language: Language;
  viewport?: WebsiteViewport; frame?: WebsiteViewport;
  opacity?: number;
}) {
  const source = normalizeWebsiteUrl(url);
  if (!visible || !source || (editor && source !== previewUrl)) {
    return editor ? <div className="stream-placeholder">{language === 'de' ? 'Website · Vorschau im Inspektor laden' : 'Website · load preview in the inspector'}</div> : null;
  }
  const style: CSSProperties = { opacity: normalizeWebsiteOpacity(opacity) / 100 };
  if (viewport && frame) {
    const scale = Math.min(frame.width / viewport.width, frame.height / viewport.height);
    Object.assign(style, {
      position: 'absolute', width: viewport.width, height: viewport.height,
      left: (frame.width - viewport.width * scale) / 2,
      top: (frame.height - viewport.height * scale) / 2,
      transform: `scale(${scale})`, transformOrigin: 'top left',
    });
  }
  return <WebsiteFrame key={source} source={source} language={language} style={style} />;
}

function WebsiteFrame({ source, language, style }: { source: string; language: Language; style?: CSSProperties }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <div className="stream-placeholder" role="status">{language === 'de' ? 'Website konnte nicht geladen werden.' : 'Could not load website.'}</div>;
  return <iframe className="stream-website" title="Website" src={source} style={style} sandbox="allow-scripts"
    referrerPolicy="no-referrer" tabIndex={-1} onError={() => setFailed(true)} />;
}
