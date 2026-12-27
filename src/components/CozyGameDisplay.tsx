import { BookOpen, Hash, Puzzle, Trophy } from 'lucide-react';
import { GAME_LABELS, type GameOutput } from '../chatGames.ts';
import { uiText } from '../translations.ts';
import './cozyGames.css';
import { HangmanDrawing, HangmanWord } from './HangmanWord.tsx';

export function CozyGameDisplay({ output, now }: { output: GameOutput; now: number }) {
  const r = output.round;
  if (!r || r.kind === 'quiz') return null;
  const result = r.phase === 'result';
  const seconds = Math.max(0, Math.ceil((r.phase === 'paused' ? r.remaining : r.deadline - now) / 1000));
  const status = result
    ? uiText('Ergebnis', 'Result')
    : r.phase === 'paused'
      ? uiText('Pausiert', 'Paused')
      : r.phase === 'settling'
        ? uiText('Wird gespeichert', 'Saving')
        : uiText(`${seconds}s übrig`, `${seconds}s left`);
  const Icon = result ? Trophy : r.kind === 'number' ? Hash : r.kind === 'word' ? Puzzle : BookOpen;
  const example = r.kind === 'number' ? uiText('!play <Zahl>', '!play <number>') : r.kind === 'word' ? uiText('!play <Wort>', '!play <word>') : '!play 1';
  const total = r.votes.reduce((sum, v) => sum + v, 0);
  const gameTitle = {
    quiz: GAME_LABELS.quiz,
    number: uiText(GAME_LABELS.number, 'Number Guess'),
    word: uiText(GAME_LABELS.word, 'Word Guess'),
    adventure: uiText(GAME_LABELS.adventure, 'Chat Adventure')
  }[r.kind];

  return (
    <section className="cozy-game" data-kind={r.kind} data-phase={r.phase} data-exiting={result && now >= r.until - 300 ? 'true' : undefined} aria-label={gameTitle}>
      <article className="cozy-game-card" key={r.id}>
        <header className="cozy-game-heading">
          <span className="cozy-game-title"><span className="cozy-game-icon"><Icon size={20} aria-hidden="true" /></span>{gameTitle}</span>
          <span className="cozy-game-status">{status}</span>
        </header>
        <div className="cozy-game-body">
          {result ? (
            <div className="cozy-game-result" role="status">
              {r.kind === 'word' && <HangmanDrawing remaining={r.word?.remaining ?? 8} />}
              <span className="cozy-game-eyebrow">{r.winners?.length ? uiText('Gut gespielt!', 'Well played!') : uiText('Runde beendet', 'Round ended')}</span>
              <h3>{r.result}</h3>
            </div>
          ) : (
            <>
              {r.kind === 'word' ? <HangmanWord round={r} /> : <h3 className={r.kind === 'number' ? 'cozy-number-prompt' : ''}>{r.prompt}</h3>}
              {r.hint && <p className="cozy-game-hint"><strong>{uiText('Hinweis', 'Hint')}</strong>{r.hint}</p>}
              {r.kind === 'adventure' && r.choices.length > 0 && (
                <ol className="cozy-choices">
                  {r.choices.map((choice, i) => <li key={i}><b>{i + 1}</b><span>{choice}</span><small>{r.votes[i] || 0} {uiText('Stimmen', 'votes')}</small></li>)}
                </ol>
              )}
            </>
          )}
          {output.storageError && <p className="cozy-game-error" role="alert">{output.storageError}</p>}
        </div>
        <footer className="cozy-game-footer">
          {r.phase === 'running' ? (
            <>
              <span>
                {r.kind === 'adventure' ? uiText('Entscheidet gemeinsam', 'Vote together') : uiText('Mach mit im Chat', 'Join in chat')}{' '}
                {r.kind === 'word' ? (
                  <><code>!play A</code> {uiText('oder', 'or')} <code>{example}</code><small className="hangman-scoring">{uiText('Wer das Wort vollständig löst, erhält 10 Punkte.', 'Solving the full word earns 10 points.')}</small></>
                ) : (
                  <code>{example}</code>
                )}
              </span>
              {r.kind === 'adventure' && <small>{total} {uiText('Stimmen', 'votes')}</small>}
            </>
          ) : (
            <span role="status">
              {r.phase === 'paused'
                ? uiText('Kurze Pause · Gleich geht’s weiter', 'Short pause · Resuming soon')
                : r.phase === 'settling'
                  ? uiText('Auswertung wird gespeichert. Antworten sind geschlossen.', 'Saving results. Answers are closed.')
                  : uiText('Danke fürs Mitspielen!', 'Thanks for playing!')}
            </span>
          )}
        </footer>
      </article>
    </section>
  );
}
