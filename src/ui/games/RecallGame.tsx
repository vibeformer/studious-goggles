import { useId, useState } from 'preact/hooks';
import type { Image } from '../../content/schema';
import { gradeRecall, type PerFact, type RecallRound } from '../../engine/rounds';
import { LessonImage } from '../components/LessonImage';
import { GameFrame, outcome, type Outcome } from './GameFrame';

/** Multiple choice with native radios in a fieldset, or a labelled fill-in. Enter or Check grades. */
export function RecallGame({ round, onDone, image }: { round: RecallRound; onDone: (p: PerFact) => void; image?: Image }) {
  const id = useId();
  const [choice, setChoice] = useState('');
  const [typed, setTyped] = useState('');
  const [result, setResult] = useState<Outcome | null>(null);
  const [perFact, setPerFact] = useState<PerFact>({});
  const [notice, setNotice] = useState('');

  const check = (e: Event) => {
    e.preventDefault();
    if (result) return;
    const input = round.mode === 'fill' ? typed : choice;
    if (!input.trim()) {
      setNotice(round.mode === 'fill' ? 'Type an answer first.' : 'Choose an answer first.');
      return;
    }
    const graded = gradeRecall(round, input);
    const ok = graded[round.factId];
    setPerFact(graded);
    setResult(outcome(ok, ok ? `It's ${round.answer}.` : `The answer is ${round.answer}.`, `${round.factId}|${input}`));
  };

  return (
    <GameFrame type="recall" result={result} notice={notice} onContinue={() => onDone(perFact)}>
      <form class="recall" onSubmit={check}>
        {image && <LessonImage image={image} />}
        {round.mode === 'choice' ? (
          <fieldset class="options" disabled={!!result}>
            <legend class="game__question">{round.question}</legend>
            {round.options.map((o, i) => (
              <div class="option" key={o}>
                <input type="radio" id={`${id}-${i}`} name={`${id}-choice`} value={o} checked={choice === o} onChange={() => setChoice(o)} />
                <label htmlFor={`${id}-${i}`}>
                  {o}
                  {result && o === round.answer && <span class="mark mark--ok"> ✓ correct answer</span>}
                  {result && !result.ok && o === choice && <span class="mark mark--miss"> ✗ your answer</span>}
                </label>
              </div>
            ))}
          </fieldset>
        ) : (
          <div class="fill">
            <label class="game__question" htmlFor={`${id}-fill`}>
              {round.question}
            </label>
            <input
              id={`${id}-fill`}
              class="text-input"
              type="text"
              autoComplete="off"
              spellcheck={false}
              value={typed}
              readOnly={!!result}
              onInput={(e) => setTyped(e.currentTarget.value)}
            />
          </div>
        )}
        {!result && (
          <button type="submit" class="btn btn--primary">
            Check
          </button>
        )}
      </form>
    </GameFrame>
  );
}
