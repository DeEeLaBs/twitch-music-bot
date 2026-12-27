import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Copy,
  ExternalLink,
  Headphones,
  Loader2,
  LogIn,
  Music2,
  Radio,
  Sparkles,
  X
} from 'lucide-react';
import type { BotConfig } from '../types.ts';
import { apiFetch } from '../apiClient.ts';
import {
  SETUP_WIZARD_STEPS,
  getSetupAccountSummary,
  nextSetupStep,
  prevSetupStep,
  type SetupWizardStep
} from '../setupWizard.ts';

interface FirstRunSetupModalProps {
  config: BotConfig;
  onSaveConfig: (updated: Partial<BotConfig>) => Promise<void>;
  onComplete: (openSettings?: boolean) => Promise<void>;
  onDismiss: () => Promise<void>;
}

interface TwitchOAuthStatus {
  state: string;
  userCode?: string;
  verificationUri?: string;
  login?: string;
  error?: string;
}

export const FirstRunSetupModal: React.FC<FirstRunSetupModalProps> = ({
  config,
  onSaveConfig,
  onComplete,
  onDismiss
}) => {
  const [step, setStep] = useState<SetupWizardStep>('welcome');
  const [language, setLanguage] = useState<'de' | 'en'>(config.language === 'en' ? 'en' : 'de');
  const [twitchChannel, setTwitchChannel] = useState(config.twitchChannel || '');
  const [twitchClientId, setTwitchClientId] = useState(config.twitchClientId || '');
  const [twitchOAuth, setTwitchOAuth] = useState<TwitchOAuthStatus>({ state: 'idle' });
  const [copiedCode, setCopiedCode] = useState(false);

  const [provider, setProvider] = useState<'youtube_music' | 'spotify'>(
    config.playbackProvider === 'spotify' ? 'spotify' : 'youtube_music'
  );
  const [spotifyClientId, setSpotifyClientId] = useState(config.spotifyClientId || '');
  const [spotifyBusy, setSpotifyBusy] = useState(false);
  const [spotifyError, setSpotifyError] = useState('');

  const [googleBusy, setGoogleBusy] = useState(false);
  const [googleReady, setGoogleReady] = useState(false);
  const [googleInfo, setGoogleInfo] = useState('');
  const [googleError, setGoogleError] = useState('');
  const [finishing, setFinishing] = useState(false);

  const spotifyPollRef = useRef<number | null>(null);
  const googlePollRef = useRef<number | null>(null);

  const de = language === 'de';
  const summary = getSetupAccountSummary(config);
  const stepIndex = SETUP_WIZARD_STEPS.indexOf(step);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !finishing) {
        void onDismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (spotifyPollRef.current) clearInterval(spotifyPollRef.current);
      if (googlePollRef.current) clearInterval(googlePollRef.current);
    };
  }, [finishing, onDismiss]);

  useEffect(() => {
    if (twitchOAuth.state !== 'pending') return;
    const timer = window.setInterval(async () => {
      try {
        const res = await apiFetch('/api/twitch/oauth/poll', { method: 'POST' });
        const data = (await res.json()) as TwitchOAuthStatus & { message?: string };
        if (!res.ok) throw new Error(data.error || data.message || 'Twitch OAuth failed');
        setTwitchOAuth(data);
      } catch (err) {
        setTwitchOAuth({ state: 'error', error: err instanceof Error ? err.message : String(err) });
      }
    }, 5000);
    return () => clearInterval(timer);
  }, [twitchOAuth.state]);

  const handleLanguageChange = async (nextLang: 'de' | 'en') => {
    setLanguage(nextLang);
    try {
      await onSaveConfig({ language: nextLang });
    } catch {
      // Non-fatal during onboarding
    }
  };

  const startTwitchConnect = async () => {
    try {
      const clientId = twitchClientId.trim();
      if (!clientId && !config.twitchBuiltInAppAvailable) {
        setTwitchOAuth({
          state: 'error',
          error: de ? 'Bitte zuerst deine Twitch Client-ID eingeben.' : 'Please enter your Twitch Client ID first.'
        });
        return;
      }
      await onSaveConfig({
        twitchChannel: twitchChannel.trim(),
        ...(clientId ? { twitchClientId: clientId } : {})
      });
      const res = await apiFetch('/api/twitch/oauth/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId })
      });
      const data = (await res.json()) as TwitchOAuthStatus & { message?: string };
      if (!res.ok) throw new Error(data.error || data.message || 'Twitch login failed');
      setTwitchOAuth(data);
      if (data.verificationUri) window.open(data.verificationUri, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setTwitchOAuth({ state: 'error', error: err instanceof Error ? err.message : String(err) });
    }
  };

  const connectSpotify = async () => {
    const clientId = spotifyClientId.trim();
    if (!clientId) {
      setSpotifyError(de ? 'Bitte zuerst deine Spotify Client ID eintragen.' : 'Please enter your Spotify Client ID first.');
      return;
    }
    setSpotifyError('');
    setSpotifyBusy(true);
    try {
      await onSaveConfig({ spotifyClientId: clientId, playbackProvider: 'spotify' });
      window.open('/auth/spotify/login', '_blank', 'noopener,noreferrer');
      let attempts = 0;
      if (spotifyPollRef.current) clearInterval(spotifyPollRef.current);
      spotifyPollRef.current = window.setInterval(async () => {
        attempts++;
        try {
          const res = await apiFetch('/api/spotify/status');
          const status = (await res.json()) as { connected?: boolean };
          if (status.connected || attempts >= 45) {
            if (spotifyPollRef.current) clearInterval(spotifyPollRef.current);
            spotifyPollRef.current = null;
            setSpotifyBusy(false);
            if (!status.connected && attempts >= 45) {
              setSpotifyError(de ? 'Zeitüberschreitung beim Warten auf Spotify.' : 'Timed out waiting for Spotify.');
            }
          }
        } catch {
          if (attempts >= 45) {
            if (spotifyPollRef.current) clearInterval(spotifyPollRef.current);
            spotifyPollRef.current = null;
            setSpotifyBusy(false);
          }
        }
      }, 1000);
    } catch (err) {
      setSpotifyBusy(false);
      setSpotifyError(err instanceof Error ? err.message : String(err));
    }
  };

  const startGoogleLogin = async () => {
    if (googleBusy) return;
    setGoogleBusy(true);
    setGoogleError('');
    setGoogleInfo('');
    try {
      await onSaveConfig({ playbackProvider: 'youtube_music' });
      const res = await fetch('http://127.0.0.1:9863/api/v1/auth/google-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ switchAccount: googleReady })
      });
      const payload = (await res.json().catch(() => ({}))) as { success?: boolean; error?: string };
      if (!res.ok || payload.success === false) {
        throw new Error(payload.error || (de ? 'Google-Anmeldung konnte nicht gestartet werden.' : 'Could not start Google sign-in.'));
      }
      setGoogleInfo(
        de
          ? 'Anmeldefenster geöffnet. Schließe es erst nach erfolgreichem Login.'
          : 'Sign-in window opened. Close it only after login completes.'
      );
      if (googlePollRef.current) clearInterval(googlePollRef.current);
      googlePollRef.current = window.setInterval(async () => {
        try {
          const statusRes = await fetch('http://127.0.0.1:9863/api/v1/auth/google-status');
          const status = (await statusRes.json()) as { authenticated?: boolean; state?: string; message?: string; error?: string };
          if (status.authenticated) {
            setGoogleReady(true);
            setGoogleBusy(false);
            setGoogleInfo(de ? 'Google / YouTube Music verbunden.' : 'Google / YouTube Music connected.');
            if (googlePollRef.current) clearInterval(googlePollRef.current);
            googlePollRef.current = null;
          } else if (status.state === 'error' || status.state === 'idle') {
            setGoogleBusy(false);
            const errText = status.message || status.error;
            if (errText) setGoogleError(errText);
            if (googlePollRef.current) clearInterval(googlePollRef.current);
            googlePollRef.current = null;
          }
        } catch {
          // Keep polling briefly while desktop auth window is open
        }
      }, 1000);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const unreachable = /failed to fetch|networkerror|err_connection_refused/i.test(msg);
      setGoogleError(
        unreachable
          ? (de
              ? 'Desktop-Auth-Server (Port 9863) nicht erreichbar. Starte die Desktop-App oder kopple YTMDesktop später im Setup-Tab.'
              : 'Desktop auth server (port 9863) is unreachable. Launch the desktop app or pair YTMDesktop later in the Setup tab.')
          : msg
      );
      setGoogleBusy(false);
    }
  };

  const finishSetup = async (openSettings = false) => {
    setFinishing(true);
    try {
      await onComplete(openSettings);
    } finally {
      setFinishing(false);
    }
  };

  const stepLabels = de
    ? ['Willkommen', 'Twitch', 'Musik', 'Fertig']
    : ['Welcome', 'Twitch', 'Music', 'Done'];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="first-run-setup-title"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-neutral-800 bg-neutral-900 shadow-2xl overflow-hidden">
        {/* Header + Stepper */}
        <div className="border-b border-neutral-800 bg-neutral-950/60 px-6 py-5">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-600/20 text-purple-400 border border-purple-500/30">
                <Sparkles className="h-5 w-5" />
              </div>
              <div>
                <h2 id="first-run-setup-title" className="text-lg font-bold text-white">
                  {de ? 'Ersteinrichtung' : 'First-Time Setup'}
                </h2>
                <p className="text-xs text-neutral-400">
                  {de
                    ? 'Verknüpfe deine Accounts in wenigen Schritten, um direkt loszulegen.'
                    : 'Link your accounts in a few steps before customizing your bot.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void onDismiss()}
              disabled={finishing}
              aria-label={de ? 'Später einrichten' : 'Set up later'}
              className="rounded-lg p-2 text-neutral-400 hover:bg-neutral-800 hover:text-white transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-5 grid grid-cols-4 gap-2">
            {SETUP_WIZARD_STEPS.map((id, idx) => {
              const active = idx === stepIndex;
              const done = idx < stepIndex;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setStep(id)}
                  className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                    active
                      ? 'border-purple-500/60 bg-purple-600/15 text-purple-200'
                      : done
                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                        : 'border-neutral-800 bg-neutral-900/70 text-neutral-500 hover:text-neutral-300'
                  }`}
                >
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                      active
                        ? 'bg-purple-600 text-white'
                        : done
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-neutral-800 text-neutral-400'
                    }`}
                  >
                    {done ? '✓' : idx + 1}
                  </span>
                  <span className="truncate">{stepLabels[idx]}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 min-h-[290px]">
          {step === 'welcome' && (
            <div className="space-y-5">
              <div className="rounded-xl border border-neutral-800 bg-neutral-950/60 p-4 space-y-2">
                <h3 className="text-base font-semibold text-white">
                  {de ? 'Willkommen beim Twitch Music Bot!' : 'Welcome to Twitch Music Bot!'}
                </h3>
                <p className="text-sm text-neutral-300 leading-relaxed">
                  {de
                    ? 'In den nächsten zwei Schritten verknüpfst du deinen Twitch-Kanal sowie deinen bevorzugten Musik-Player (YouTube Music oder Spotify). Danach kannst du Overlays, Chat-Befehle, Begrüßungen und Alerts frei personalisieren.'
                    : 'In the next two steps you will link your Twitch channel and your preferred music provider (YouTube Music or Spotify). Afterwards you can freely customize overlays, chat commands, greetings, and alerts.'}
                </p>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-400">
                  {de ? 'Sprache / Language' : 'Language / Sprache'}
                </label>
                <div className="grid grid-cols-2 gap-3">
                  {(['de', 'en'] as const).map(lang => (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => void handleLanguageChange(lang)}
                      className={`rounded-xl border px-4 py-3 text-sm font-medium transition-colors ${
                        language === lang
                          ? 'border-purple-500 bg-purple-600/20 text-white'
                          : 'border-neutral-800 bg-neutral-950/50 text-neutral-400 hover:text-white'
                      }`}
                    >
                      {lang === 'de' ? 'Deutsch' : 'English'}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {step === 'twitch' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Radio className="h-5 w-5 text-purple-400" />
                  <h3 className="text-base font-semibold text-white">
                    {de ? 'Twitch-Account verknüpfen' : 'Link Twitch Account'}
                  </h3>
                </div>
                <StatusBadge
                  ready={summary.twitchReady}
                  readyLabel={de ? 'Verbunden' : 'Connected'}
                  idleLabel={de ? 'Nicht verbunden' : 'Not connected'}
                />
              </div>

              <div className="space-y-3">
                <div>
                  <label htmlFor="wizard-twitch-channel" className="block text-xs font-medium text-neutral-300 mb-1">
                    {de ? 'Twitch-Kanalname' : 'Twitch Channel Name'}
                  </label>
                  <input
                    id="wizard-twitch-channel"
                    type="text"
                    value={twitchChannel}
                    onChange={e => setTwitchChannel(e.target.value)}
                    placeholder={de ? 'z. B. dein_kanalname' : 'e.g. your_channel'}
                    className="w-full rounded-xl border border-neutral-800 bg-neutral-950 px-3.5 py-2.5 text-sm text-white placeholder-neutral-500 focus:border-purple-500 focus:outline-none"
                  />
                </div>

                {!config.twitchBuiltInAppAvailable && (
                  <div>
                    <label htmlFor="wizard-twitch-client-id" className="block text-xs font-medium text-neutral-300 mb-1">
                      Twitch Client ID
                    </label>
                    <input
                      id="wizard-twitch-client-id"
                      type="text"
                      value={twitchClientId}
                      onChange={e => setTwitchClientId(e.target.value)}
                      placeholder="Twitch Application Client ID"
                      className="w-full rounded-xl border border-neutral-800 bg-neutral-950 px-3.5 py-2.5 text-sm text-white placeholder-neutral-500 focus:border-purple-500 focus:outline-none"
                    />
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => void startTwitchConnect()}
                    className="inline-flex items-center gap-2 rounded-xl bg-purple-600 hover:bg-purple-500 px-4 py-2.5 text-sm font-semibold text-white transition-colors"
                  >
                    {twitchOAuth.state === 'pending' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <LogIn className="h-4 w-4" />
                    )}
                    {de ? 'Mit Twitch verbinden' : 'Connect with Twitch'}
                  </button>
                  {config.twitchBotUsername && (
                    <span className="text-xs text-emerald-400">
                      {de ? `Angemeldet als @${config.twitchBotUsername}` : `Signed in as @${config.twitchBotUsername}`}
                    </span>
                  )}
                </div>

                {twitchOAuth.state === 'pending' && twitchOAuth.userCode && (
                  <div className="rounded-xl border border-purple-500/30 bg-purple-950/20 p-3.5 text-xs space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-neutral-300">
                        {de ? 'Aktivierungscode:' : 'Activation code:'}{' '}
                        <strong className="font-mono text-sm text-white">{twitchOAuth.userCode}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(twitchOAuth.userCode || '');
                          setCopiedCode(true);
                          setTimeout(() => setCopiedCode(false), 2000);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-neutral-700 bg-neutral-900 px-2.5 py-1 text-neutral-200 hover:bg-neutral-800"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        {copiedCode ? (de ? 'Kopiert' : 'Copied') : (de ? 'Kopieren' : 'Copy')}
                      </button>
                    </div>
                    {twitchOAuth.verificationUri && (
                      <a
                        href={twitchOAuth.verificationUri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-purple-300 hover:underline"
                      >
                        {de ? 'Twitch-Seite erneut öffnen' : 'Reopen Twitch page'}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                )}

                {twitchOAuth.state === 'error' && twitchOAuth.error && (
                  <div className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-950/20 p-3 text-xs text-red-300">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{twitchOAuth.error}</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {step === 'music' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Music2 className="h-5 w-5 text-emerald-400" />
                  <h3 className="text-base font-semibold text-white">
                    {de ? 'Musik-Provider verknüpfen' : 'Link Music Provider'}
                  </h3>
                </div>
                <StatusBadge
                  ready={summary.anyMusicReady || googleReady}
                  readyLabel={de ? 'Verbunden' : 'Connected'}
                  idleLabel={de ? 'Optional' : 'Optional'}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setProvider('youtube_music')}
                  className={`flex items-center justify-between rounded-xl border px-3.5 py-3 text-sm font-medium transition-colors ${
                    provider === 'youtube_music'
                      ? 'border-red-500/60 bg-red-500/10 text-white'
                      : 'border-neutral-800 bg-neutral-950/50 text-neutral-400 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Headphones className="h-4 w-4 text-red-400" />
                    YouTube Music
                  </span>
                  {(summary.ytmReady || googleReady) && <CheckCircle2 className="h-4 w-4 text-emerald-400" />}
                </button>

                <button
                  type="button"
                  onClick={() => setProvider('spotify')}
                  className={`flex items-center justify-between rounded-xl border px-3.5 py-3 text-sm font-medium transition-colors ${
                    provider === 'spotify'
                      ? 'border-emerald-500/60 bg-emerald-500/10 text-white'
                      : 'border-neutral-800 bg-neutral-950/50 text-neutral-400 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Music2 className="h-4 w-4 text-emerald-400" />
                    Spotify
                  </span>
                  {summary.spotifyReady && <CheckCircle2 className="h-4 w-4 text-emerald-400" />}
                </button>
              </div>

              {provider === 'youtube_music' ? (
                <div className="rounded-xl border border-neutral-800 bg-neutral-950/60 p-4 space-y-3">
                  <p className="text-xs text-neutral-300 leading-relaxed">
                    {de
                      ? 'Melde dich in der Desktop-App mit deinem Google-Konto für YouTube Music an. Alternativ kannst du im Setup-Tab jederzeit den YTM-Companion koppeln.'
                      : 'Sign in with your Google account for YouTube Music in the desktop app, or pair YTM Companion anytime in the Setup tab.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => void startGoogleLogin()}
                    disabled={googleBusy}
                    className="inline-flex items-center gap-2 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-60 px-4 py-2.5 text-sm font-semibold text-white transition-colors"
                  >
                    {googleBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
                    {de ? 'Google-Anmeldung starten' : 'Start Google Sign-In'}
                  </button>
                  {googleInfo && <p className="text-xs text-emerald-400">{googleInfo}</p>}
                  {googleError && <p className="text-xs text-red-400">{googleError}</p>}
                </div>
              ) : (
                <div className="rounded-xl border border-neutral-800 bg-neutral-950/60 p-4 space-y-3">
                  <div>
                    <label htmlFor="wizard-spotify-client-id" className="block text-xs font-medium text-neutral-300 mb-1">
                      Spotify Client ID
                    </label>
                    <input
                      id="wizard-spotify-client-id"
                      type="text"
                      value={spotifyClientId}
                      onChange={e => setSpotifyClientId(e.target.value)}
                      placeholder="Spotify Developer App Client ID"
                      className="w-full rounded-xl border border-neutral-800 bg-neutral-900 px-3.5 py-2.5 text-sm text-white placeholder-neutral-500 focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => void connectSpotify()}
                    disabled={spotifyBusy}
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 px-4 py-2.5 text-sm font-semibold text-white transition-colors"
                  >
                    {spotifyBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
                    {de ? 'Mit Spotify verbinden' : 'Connect Spotify'}
                  </button>
                  {spotifyError && <p className="text-xs text-red-400">{spotifyError}</p>}
                </div>
              )}
            </div>
          )}

          {step === 'done' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-4 space-y-2">
                <h3 className="text-base font-semibold text-white">
                  {de ? 'Alles bereit für deine Personalisierung!' : 'Ready for customization!'}
                </h3>
                <p className="text-xs text-neutral-300">
                  {de
                    ? 'Du kannst jetzt Overlays, Chat-Befehle, Begrüßungen und Alerts nach deinen Wünschen anpassen. Fehlende Accounts lassen sich jederzeit im Setup-Tab nachholen.'
                    : 'You can now customize overlays, chat commands, greetings, and alerts. Missing accounts can be linked anytime in the Setup tab.'}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <SummaryCard
                  label="Twitch"
                  ready={summary.twitchReady}
                  readyText={de ? 'Verbunden' : 'Connected'}
                  idleText={de ? 'Übersprungen' : 'Skipped'}
                />
                <SummaryCard
                  label="YouTube Music"
                  ready={summary.ytmReady || googleReady}
                  readyText={de ? 'Bereit' : 'Ready'}
                  idleText={de ? 'Optional' : 'Optional'}
                />
                <SummaryCard
                  label="Spotify"
                  ready={summary.spotifyReady}
                  readyText={de ? 'Verbunden' : 'Connected'}
                  idleText={de ? 'Optional' : 'Optional'}
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-800 bg-neutral-950/60 px-6 py-4">
          <div>
            {step === 'welcome' ? (
              <button
                type="button"
                onClick={() => void onDismiss()}
                disabled={finishing}
                className="text-xs font-medium text-neutral-400 hover:text-white transition-colors"
              >
                {de ? 'Später einrichten' : 'Set up later'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setStep(prevSetupStep(step))}
                className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-700 bg-neutral-900 px-3.5 py-2 text-xs font-medium text-neutral-200 hover:bg-neutral-800"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                {de ? 'Zurück' : 'Back'}
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            {(step === 'twitch' || step === 'music') && (
              <button
                type="button"
                onClick={() => setStep(nextSetupStep(step))}
                className="rounded-xl px-3.5 py-2 text-xs font-medium text-neutral-400 hover:text-white transition-colors"
              >
                {de ? 'Überspringen' : 'Skip'}
              </button>
            )}

            {step !== 'done' ? (
              <button
                type="button"
                onClick={() => {
                  if (step === 'twitch' && twitchChannel.trim()) {
                    void onSaveConfig({ twitchChannel: twitchChannel.trim() }).catch(() => {});
                  }
                  setStep(nextSetupStep(step));
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 px-4 py-2 text-sm font-semibold text-white transition-colors"
              >
                {step === 'welcome' ? (de ? 'Setup starten' : 'Start Setup') : (de ? 'Weiter' : 'Next')}
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={finishing}
                  onClick={() => void finishSetup(true)}
                  className="rounded-xl border border-neutral-700 bg-neutral-900 hover:bg-neutral-800 px-3.5 py-2 text-xs font-medium text-neutral-200 transition-colors"
                >
                  {de ? 'Zu den Einstellungen' : 'Open Setup Tab'}
                </button>
                <button
                  type="button"
                  disabled={finishing}
                  onClick={() => void finishSetup(false)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-sm font-semibold text-white transition-colors"
                >
                  {finishing && <Loader2 className="h-4 w-4 animate-spin" />}
                  {de ? 'Personalisierung starten' : 'Start Customizing'}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

function StatusBadge({ ready, readyLabel, idleLabel }: { ready: boolean; readyLabel: string; idleLabel: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
        ready
          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
          : 'bg-neutral-800 text-neutral-400 border border-neutral-700'
      }`}
    >
      <CheckCircle2 className="h-3.5 w-3.5" />
      {ready ? readyLabel : idleLabel}
    </span>
  );
}

function SummaryCard({
  label,
  ready,
  readyText,
  idleText
}: {
  label: string;
  ready: boolean;
  readyText: string;
  idleText: string;
}) {
  return (
    <div className="rounded-xl border border-neutral-800 bg-neutral-950/60 p-3.5 flex items-center justify-between">
      <span className="text-sm font-medium text-white">{label}</span>
      <span className={`text-xs font-semibold ${ready ? 'text-emerald-400' : 'text-neutral-500'}`}>
        {ready ? readyText : idleText}
      </span>
    </div>
  );
}
