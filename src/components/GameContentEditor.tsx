import { useRef, useState } from 'react';
import { MAX_ADVENTURES, type GameSettings, type GameKind } from '../chatGames.ts';
import { uiText } from '../translations.ts';

const newId = () => crypto.randomUUID();

export function GameContentEditor({ value, onChange, kind }: { value: GameSettings; kind?: GameKind; onChange: (settings: GameSettings) => void }) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const defaultCategory = uiText('Allgemein', 'General');
  const categories = [...new Set(value.quizzes.map(q => q.category || defaultCategory))].sort((a, b) => a.localeCompare(b));
  const [selectedId, setSelectedId] = useState('');
  const questionInput = useRef<HTMLInputElement>(null);
  const selected = value.quizzes.find(q => q.id === selectedId) || value.quizzes[0];
  const matches = value.quizzes.filter(q => (!category || (q.category || defaultCategory) === category) && q.question.toLowerCase().includes(search.toLowerCase()));
  const selectQuestion = (id: string) => { setSelectedId(id); questionInput.current?.focus(); };
  const s = value;
  const patch = (update: Partial<GameSettings>) => onChange({ ...s, ...update });

  return (
    <div className="game-content-editor">
      <details hidden={!!kind && kind !== 'quiz'}>
        <summary>{uiText('Quizfragen', 'Quiz Questions')} <span>{s.quizzes.length}/1000</span></summary>
        <p>{uiText('Pro Frage zählt die erste Antwort einer Person. Alle richtigen Antworten erhalten 10 Punkte.', 'The first answer per viewer counts for each question. All correct answers earn 10 points.')}</p>
        <div className="question-browser">
          <label>
            {uiText('Kategorie filtern', 'Filter category')}
            <select value={category} onChange={e => { setCategory(e.target.value); setSelectedId(value.quizzes.find(q => !e.target.value || (q.category || defaultCategory) === e.target.value)?.id || ''); setSearch(''); }}>
              <option value="">{uiText('Alle Kategorien', 'All categories')}</option>
              {categories.map(c => <option key={c} value={c}>{c} ({s.quizzes.filter(q => (q.category || defaultCategory) === c).length})</option>)}
            </select>
          </label>
          <div className="question-browser-tools">
            <label>
              {uiText('Frage suchen', 'Search question')}
              <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder={uiText('Fragetext durchsuchen …', 'Search question text …')} />
            </label>
            <button
              type="button"
              disabled={s.quizzes.length >= 1000}
              onClick={() => {
                const id = newId();
                setSearch('');
                setSelectedId(id);
                patch({ quizzes: [...s.quizzes, { id, category: category || defaultCategory, question: uiText('Neue Frage', 'New question'), answers: [uiText('Antwort A', 'Answer A'), uiText('Antwort B', 'Answer B'), uiText('Antwort C', 'Answer C'), uiText('Antwort D', 'Answer D')], correct: 0 }] });
                requestAnimationFrame(() => { questionInput.current?.focus(); questionInput.current?.select(); });
              }}
            >
              {uiText('+ Neue Frage', '+ New question')}
            </button>
          </div>
          <label>
            {uiText('Frage auswählen', 'Select question')}
            <select value={selected?.id || ''} onChange={e => selectQuestion(e.target.value)}>
              {selected && !matches.some(q => q.id === selected.id) && <option value={selected.id}>{uiText('Aktuell:', 'Current:')} {selected.question}</option>}
              {matches.map(q => <option key={q.id} value={q.id}>{s.quizzes.indexOf(q) + 1}. {q.question}</option>)}
            </select>
          </label>
          <div className="question-navigation">
            <span role="status">{matches.length} {uiText('von', 'of')} {s.quizzes.length} {uiText('Fragen', 'questions')}</span>
            <button type="button" disabled={!selected || matches.indexOf(selected) <= 0} onClick={() => selectQuestion(matches[matches.indexOf(selected!) - 1].id)}>{uiText('← Zurück', '← Previous')}</button>
            <button type="button" disabled={!selected || matches.indexOf(selected) < 0 || matches.indexOf(selected) === matches.length - 1} onClick={() => selectQuestion(matches[matches.indexOf(selected!) + 1].id)}>{uiText('Weiter →', 'Next →')}</button>
          </div>
          {!matches.length && <p role="status">{uiText('Keine passende Frage. Suche ändern oder eine neue Frage anlegen.', 'No matching question. Adjust your search or add a new question.')}</p>}
        </div>
        {s.quizzes.filter(q => q.id === selected?.id).map(q => (
          <article className="game-content-card" key={q.id}>
            <div className="game-card-heading">
              <strong>{uiText('Frage', 'Question')} {s.quizzes.indexOf(q) + 1}</strong>
              <button disabled={s.quizzes.length <= 1} onClick={() => { if (confirm(uiText('Diese Frage entfernen?', 'Remove this question?'))) { setSelectedId(s.quizzes.find(x => x.id !== q.id)?.id || ''); patch({ quizzes: s.quizzes.filter(x => x.id !== q.id) }); } }}>
                {uiText('Frage entfernen', 'Remove question')}
              </button>
            </div>
            <label>{uiText('Kategorie', 'Category')}<input list="quiz-categories" maxLength={60} value={q.category || defaultCategory} onChange={e => patch({ quizzes: s.quizzes.map(x => x.id === q.id ? { ...x, category: e.target.value } : x) })} /><datalist id="quiz-categories">{categories.map(c => <option value={c} key={c} />)}</datalist></label>
            <label>{uiText('Fragetext', 'Question text')}<input ref={questionInput} maxLength={240} value={q.question} onChange={e => patch({ quizzes: s.quizzes.map(x => x.id === q.id ? { ...x, question: e.target.value } : x) })} /></label>
            {q.answers.map((answer, j) => <label key={j}>{uiText('Antwort', 'Answer')} {j + 1}<input maxLength={100} value={answer} onChange={e => patch({ quizzes: s.quizzes.map(x => x.id === q.id ? { ...x, answers: x.answers.map((a, k) => j === k ? e.target.value : a) } : x) })} /></label>)}
            <div className="game-form-row">
              <label>{uiText('Richtige Antwort', 'Correct answer')}<select value={q.correct} onChange={e => patch({ quizzes: s.quizzes.map(x => x.id === q.id ? { ...x, correct: Number(e.target.value) } : x) })}>{q.answers.map((a, j) => <option key={j} value={j}>{j + 1}: {a}</option>)}</select></label>
              <button disabled={q.answers.length >= 4} onClick={() => patch({ quizzes: s.quizzes.map(x => x.id === q.id ? { ...x, answers: [...x.answers, uiText('Neue Antwort', 'New answer')] } : x) })}>{uiText('+ Antwort', '+ Answer')}</button>
              <button disabled={q.answers.length <= 2} onClick={() => patch({ quizzes: s.quizzes.map(x => x.id === q.id ? { ...x, answers: x.answers.slice(0, -1), correct: Math.min(x.correct, x.answers.length - 2) } : x) })}>{uiText('Letzte Antwort entfernen', 'Remove last answer')}</button>
            </div>
          </article>
        ))}
      </details>

      <details hidden={!!kind && kind !== 'word'}>
        <summary>{uiText('Wörter & Hinweise', 'Words & Hints')} <span>{s.words.length}/100</span></summary>
        <p>{uiText('Gemeinsam Buchstaben mit !play A oder das ganze Wort mit !play <Wort> raten. Acht Fehlversuche; Hinweise erscheinen ab drei übrigen Versuchen. Wer das Wort vollständig löst, erhält 10 Punkte. Umlaute und ß bleiben eigenständig.', 'Guess letters together with !play A or the full word with !play <word>. Eight mistakes allowed; hints appear with three tries left. Solving the full word earns 10 points.')}</p>
        {s.words.map((w, i) => (
          <article className="game-content-card" key={w.id}>
            <div className="game-card-heading"><strong>{uiText('Wort', 'Word')} {i + 1}</strong><button disabled={s.words.length <= 1} onClick={() => patch({ words: s.words.filter(x => x.id !== w.id) })}>{uiText('Wort entfernen', 'Remove word')}</button></div>
            <label>{uiText('Lösungswort', 'Solution word')}<input maxLength={60} value={w.word} onChange={e => patch({ words: s.words.map(x => x.id === w.id ? { ...x, word: e.target.value } : x) })} /></label>
            <label>{uiText('Hinweis (optional)', 'Hint (optional)')}<input maxLength={160} value={w.hint} onChange={e => patch({ words: s.words.map(x => x.id === w.id ? { ...x, hint: e.target.value } : x) })} /></label>
          </article>
        ))}
        <button disabled={s.words.length >= 100} onClick={() => patch({ words: [...s.words, { id: newId(), word: uiText('Neues Wort', 'New word'), hint: '' }] })}>{uiText('+ Wort', '+ Word')}</button>
      </details>

      <details hidden={!!kind && kind !== 'adventure'}>
        <summary>{uiText('Abenteuer', 'Adventures')} <span>{s.adventures.length}/{MAX_ADVENTURES}</span></summary>
        <p>{uiText('Jede Szene bietet bis zu vier Entscheidungen. Eine Szene ohne Auswahl ist ein Ende. Der Chat entscheidet gemeinsam; es gibt keine individuellen Punkte.', 'Each scene offers up to four choices. A scene with no choices is an ending. Chat decides together; no individual points.')}</p>
        {s.adventures.map(a => {
          const update = (change: Partial<typeof a>) => patch({ adventures: s.adventures.map(x => x.id === a.id ? { ...x, ...change } : x) });
          const scenePatch = (id: string, change: Partial<typeof a.scenes[number]>) => update({ scenes: a.scenes.map(x => x.id === id ? { ...x, ...change } : x) });
          return (
            <article className="game-content-card" key={a.id}>
              <div className="game-card-heading"><strong>{a.name}</strong><button disabled={s.adventures.length <= 1} onClick={() => patch({ adventures: s.adventures.filter(x => x.id !== a.id) })}>{uiText('Abenteuer entfernen', 'Remove adventure')}</button></div>
              <label>{uiText('Name', 'Name')}<input maxLength={80} value={a.name} onChange={e => update({ name: e.target.value })} /></label>
              <label>{uiText('Einstiegsszene', 'Starting scene')}<select value={a.entry} onChange={e => update({ entry: e.target.value })}>{a.scenes.map((scene, i) => <option key={scene.id} value={scene.id}>{uiText('Szene', 'Scene')} {i + 1}: {scene.text.slice(0, 45)}</option>)}</select></label>
              {a.scenes.map((scene, i) => (
                <section className="game-scene-card" key={scene.id}>
                  <div className="game-card-heading"><strong>{uiText('Szene', 'Scene')} {i + 1}{!scene.choices.length ? uiText(' · Ende', ' · Ending') : ''}</strong><button disabled={a.scenes.length <= 1} onClick={() => update({ scenes: a.scenes.filter(x => x.id !== scene.id) })}>{uiText('Szene entfernen', 'Remove scene')}</button></div>
                  <label>{uiText('Szenentext', 'Scene text')}<textarea maxLength={500} value={scene.text} onChange={e => scenePatch(scene.id, { text: e.target.value })} /></label>
                  {scene.choices.map((c, j) => (
                    <div className="game-choice-edit" key={j}>
                      <label>{uiText('Option', 'Option')} {j + 1}<input maxLength={100} value={c.text} onChange={e => scenePatch(scene.id, { choices: scene.choices.map((x, k) => k === j ? { ...x, text: e.target.value } : x) })} /></label>
                      <label>{uiText('Folgeszene', 'Next scene')}<select value={c.next} onChange={e => scenePatch(scene.id, { choices: scene.choices.map((x, k) => k === j ? { ...x, next: e.target.value } : x) })}>{!a.scenes.some(x => x.id === c.next) && <option value={c.next}>{uiText('Szene fehlt – bitte auswählen', 'Scene missing – please select')}</option>}{a.scenes.map((next, k) => <option value={next.id} key={next.id}>{uiText('Szene', 'Scene')} {k + 1}: {next.text.slice(0, 35)}</option>)}</select></label>
                      <button aria-label={uiText(`Option ${j + 1} entfernen`, `Remove option ${j + 1}`)} onClick={() => scenePatch(scene.id, { choices: scene.choices.filter((_, k) => k !== j) })}>×</button>
                    </div>
                  ))}
                  <button disabled={scene.choices.length >= 4} onClick={() => scenePatch(scene.id, { choices: [...scene.choices, { text: uiText('Neue Entscheidung', 'New choice'), next: a.scenes.find(x => x.id !== scene.id)?.id || scene.id }] })}>{uiText('+ Entscheidung', '+ Choice')}</button>
                </section>
              ))}
              <button disabled={a.scenes.length >= 50} onClick={() => update({ scenes: [...a.scenes, { id: newId(), text: uiText('Eine neue Szene.', 'A new scene.'), choices: [] }] })}>{uiText('+ Szene', '+ Scene')}</button>
            </article>
          );
        })}
        <button disabled={s.adventures.length >= MAX_ADVENTURES} onClick={() => { const entry = newId(); patch({ adventures: [...s.adventures, { id: newId(), name: uiText('Neues Abenteuer', 'New Adventure'), entry, scenes: [{ id: entry, text: uiText('Hier endet euer erstes kleines Abenteuer.', 'Here ends your first little adventure.'), choices: [] }] }] }); }}>{uiText('+ Abenteuer', '+ Adventure')}</button>
      </details>
    </div>
  );
}
