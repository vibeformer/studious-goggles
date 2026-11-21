import { useRef, useState } from 'preact/hooks';
import { imageForFact } from '../../app/content';
import type { Lesson } from '../../content/schema';
import type { PerFact, Round } from '../../engine/rounds';
import { StepHeading } from '../components/StepHeading';
import { Game } from './Game';

/** Plays rounds one after another and reports every fact's result at the end. */
export function PlaySequence({ rounds, lesson, onDone }: { rounds: readonly Round[]; lesson: Lesson; onDone: (p: PerFact) => void }) {
  const [index, setIndex] = useState(0);
  const acc = useRef<PerFact>({});
  const finished = useRef(false);
  const round = rounds[index];
  if (!round) return null;
  const fact = round.type === 'recall' ? lesson.facts.find((f) => f.id === round.factId) : undefined;
  const image = fact ? imageForFact(lesson, fact) : undefined;
  return (
    <div class="play" data-testid="play">
      {rounds.length > 1 && (
        <StepHeading level={2} key={index} takeFocus={index > 0} class="play__count">
          Question {index + 1} of {rounds.length}
        </StepHeading>
      )}
      <Game
        key={index}
        round={round}
        image={image}
        onDone={(p) => {
          if (finished.current) return;
          acc.current = { ...acc.current, ...p };
          if (index + 1 < rounds.length) setIndex(index + 1);
          else {
            finished.current = true;
            onDone(acc.current);
          }
        }}
      />
    </div>
  );
}
