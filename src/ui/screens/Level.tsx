import { useMemo, useState } from 'preact/hooks';
import { lessonSources } from '../../app/content';
import { routes } from '../../app/router';
import { useContent, useStore, type GoalResult } from '../../app/store';
import type { Lesson } from '../../content/schema';
import { seedFrom } from '../../engine/rng';
import type { PerFact } from '../../engine/rounds';
import { fillLine, pickLine } from '../../host/pick';
import { listKey } from '../../storage/db';
import { Button } from '../components/Button';
import { KIND_LABEL, LICENSE_URL } from '../components/labels';
import { LessonImage } from '../components/LessonImage';
import { LiveRegion } from '../components/LiveRegion';
import { Sources } from '../components/Sources';
import { StepHeading } from '../components/StepHeading';
import { PlaySequence } from '../games/PlaySequence';
import { levelRounds } from '../games/plays';
import { Host } from '../host/Host';
import { NotFound } from './NotFound';

type Step = 'learn' | 'play' | 'why' | 'use' | 'done';
const STEPS: { id: Step; label: string }[] = [
  { id: 'learn', label: 'Learn' },
  { id: 'play', label: 'Play' },
  { id: 'why', label: 'Why it matters' },
  { id: 'use', label: 'Use it' },
  { id: 'done', label: 'Done' },
];

export function LevelScreen({ id }: { id: string }) {
  const content = useContent();
  const lesson = content.lessons.get(id);
  if (!lesson) return <NotFound what="That level" />;
  return <LevelFlow key={id} lesson={lesson} />;
}

/**
 * One level: Learn -> Play -> Why it matters -> Use it -> Done. Progress is saved as soon as the
 * game ends. Inside a session, `onFinished` replaces the bookshelf links on the Done step.
 */
export function LevelFlow({ lesson, onFinished, onGoal }: { lesson: Lesson; onFinished?: () => void; onGoal?: (g: GoalResult) => void }) {
  const store = useStore();
  const content = useContent();
  const voice = store.data.profile.voice;
  const day = store.today();
  const [step, setStep] = useState<Step>('learn');
  const [perFact, setPerFact] = useState<PerFact>({});
  const [goal, setGoal] = useState<GoalResult | null>(null);
  const [saveError, setSaveError] = useState(false);
  const rounds = useMemo(() => levelRounds(lesson, day), [lesson, day]);
  const intro = useMemo(() => fillLine(pickLine('lessonIntro', seedFrom(`${lesson.id}${day}`)).text, { level: lesson.title }), [lesson, day]);

  const finishPlay = async (p: PerFact) => {
    setPerFact(p);
    try {
      const g = await store.completeLevel(lesson.id, p);
      setGoal(g);
      onGoal?.(g);
    } catch {
      setSaveError(true);
    }
    setStep('why');
  };

  return (
    <article class="level" data-testid="level" data-level-id={lesson.id} data-step={step}>
      <ol class="steps" aria-label="Level steps">
        {STEPS.map((s) => (
          <li key={s.id} class={s.id === step ? 'steps__item is-current' : 'steps__item'} aria-current={s.id === step ? 'step' : undefined}>
            {s.label}
          </li>
        ))}
      </ol>
      {step === 'learn' && (
        <section class="step" data-testid="step-learn">
          <StepHeading>{lesson.title}</StepHeading>
          <Host mood="greet" line={`${intro} ${lesson.host.intro}`} voice={voice} size="sm" />
          {lesson.learn.map((b, i) => (
            <section class="learn-block" key={i}>
              {b.image && <LessonImage image={b.image} />}
              <p>{b.text}</p>
              <Sources lesson={lesson} claimIds={b.claimIds} />
            </section>
          ))}
          <Button onClick={() => setStep('play')}>Play the game</Button>
        </section>
      )}
      {step === 'play' && (
        <section class="step" data-testid="step-play">
          <StepHeading>Play</StepHeading>
          <p class="lead">{lesson.play.prompt}</p>
          <PlaySequence rounds={rounds} lesson={lesson} onDone={(p) => void finishPlay(p)} />
        </section>
      )}
      {step === 'why' && (
        <section class="step" data-testid="step-why">
          <StepHeading>Why it matters</StepHeading>
          {saveError && <p role="alert">Your progress could not be saved on this device. You can keep going; try again later.</p>}
          <p class="lead">{lesson.whyItMatters.text}</p>
          <Sources lesson={lesson} claimIds={lesson.whyItMatters.claimIds} />
          <Button onClick={() => setStep('use')}>Continue</Button>
        </section>
      )}
      {step === 'use' && <UseIt lesson={lesson} onNext={() => setStep('done')} />}
      {step === 'done' && <Done lesson={lesson} perFact={perFact} goal={goal} onFinished={onFinished} contentNext={nextInChapter(content, lesson.id)} />}
    </article>
  );
}

function nextInChapter(content: ReturnType<typeof useContent>, levelId: string) {
  const ch = content.chapterOf.get(levelId);
  if (!ch) return null;
  const i = ch.levels.findIndex((l) => l.id === levelId);
  return ch.levels[i + 1] ?? null;
}

function UseIt({ lesson, onNext }: { lesson: Lesson; onNext: () => void }) {
  const store = useStore();
  const [copied, setCopied] = useState('');
  const rec = lesson.recommend;
  const onList = rec ? store.data.list.some((i) => i.key === listKey(lesson.id, rec.title)) : false;
  const [listStatus, setListStatus] = useState('');

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(lesson.useIt.text);
      setCopied('Copied to the clipboard.');
    } catch {
      setCopied("Copying isn't available here. Select the sentence to copy it.");
    }
  };

  const add = async () => {
    if (!rec || onList) return;
    await store.addToList(lesson.id, rec);
    setListStatus(`Added ${rec.title} to My list.`);
  };

  return (
    <section class="step" data-testid="step-use">
      <StepHeading>Use it in conversation</StepHeading>
      <blockquote class="use-it">
        <p>{lesson.useIt.text}</p>
      </blockquote>
      <Button variant="secondary" onClick={() => void copy()}>
        Copy
      </Button>
      <LiveRegion>{copied}</LiveRegion>
      <Sources lesson={lesson} claimIds={lesson.useIt.claimIds} />
      {rec && (
        <section class="recommend" data-testid="recommend" aria-labelledby="recommend-title">
          <h2 id="recommend-title">{KIND_LABEL[rec.kind].heading}</h2>
          <p>
            <cite class="recommend__title">{rec.title}</cite> <span class="recommend__kind">({KIND_LABEL[rec.kind].noun})</span>
          </p>
          <p>Keep this question in mind: {rec.prompt}</p>
          <Button variant="secondary" aria-disabled={onList ? 'true' : undefined} onClick={() => void add()}>
            {onList ? 'On my list ✓' : 'Add to my list'}
          </Button>
          <LiveRegion>{listStatus}</LiveRegion>
        </section>
      )}
      <Button onClick={onNext}>Finish</Button>
    </section>
  );
}

function Done({
  lesson,
  perFact,
  goal,
  onFinished,
  contentNext,
}: {
  lesson: Lesson;
  perFact: PerFact;
  goal: GoalResult | null;
  onFinished?: () => void;
  contentNext: { id: string; title: string } | null;
}) {
  const store = useStore();
  const results = Object.values(perFact);
  const right = results.filter(Boolean).length;
  const line = useMemo(() => fillLine(pickLine('levelComplete', seedFrom(`${lesson.id}${store.today()}`)).text, { level: lesson.title }), [lesson, store]);
  const sources = lessonSources(lesson);
  return (
    <section class="step" data-testid="step-done">
      <StepHeading>Level complete</StepHeading>
      <Host mood="cheer" line={`${line} ${lesson.host.outro}`} voice={store.data.profile.voice} size="sm" />
      <p class="lead" data-testid="score">
        You got {right} of {results.length} right.
      </p>
      {goal?.goalMetNow && (
        <p data-testid="goal-met">
          Today's goal is done. Streak: {goal.streak.count} {goal.streak.count === 1 ? 'day' : 'days'}.
        </p>
      )}
      <footer class="attribution" data-testid="attribution">
        <p>
          Text adapted from Wikipedia:{' '}
          {sources.map((s, i) => (
            <span key={s.url}>
              {i > 0 && ', '}
              <a href={s.url} target="_blank" rel="noopener noreferrer">
                {s.article}
              </a>
            </span>
          ))}{' '}
          (
          <a href={LICENSE_URL} target="_blank" rel="noopener noreferrer">
            CC BY-SA 4.0
          </a>
          ).
        </p>
        <p data-testid="review-status">
          Fact-check: quotes verified against the cited revisions · Human review: {lesson.reviewed ? 'complete' : 'pending'}
        </p>
      </footer>
      {onFinished ? (
        <Button onClick={onFinished}>See today's summary</Button>
      ) : (
        <nav class="next-links" aria-label="What next">
          {contentNext && (
            <a class="btn btn--primary" href={routes.level(contentNext.id)}>
              Next level: {contentNext.title}
            </a>
          )}
          <a class="btn btn--secondary" href={routes.home}>
            Back to the bookshelf
          </a>
        </nav>
      )}
    </section>
  );
}
