import { useEffect, useMemo, useState } from 'preact/hooks';
import { imageForFact } from '../../app/content';
import { routes } from '../../app/router';
import { useContent, useStore, type GoalResult, type TodayPlan } from '../../app/store';
import { seedFrom } from '../../engine/rng';
import { buildReviewRound, type ReviewRound } from '../../engine/rounds';
import { displayStreak } from '../../engine/streak';
import { fillLine, pickLine } from '../../host/pick';
import { StepHeading } from '../components/StepHeading';
import { Game } from '../games/Game';
import { Host } from '../host/Host';
import { LevelFlow } from './Level';

type Phase = { kind: 'loading' } | { kind: 'review'; index: number } | { kind: 'level' } | { kind: 'summary' };

/** Today's session: due reviews first (each in a new game type), then the new level, then a summary. */
export function SessionScreen() {
  const store = useStore();
  const content = useContent();
  const [plan, setPlan] = useState<TodayPlan | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [goal, setGoal] = useState<GoalResult | null>(null);
  const [reviewScore, setReviewScore] = useState({ right: 0, total: 0 });

  useEffect(() => {
    void store.startToday().then((p) => {
      setPlan(p);
      setPhase(p.reviews.length > 0 ? { kind: 'review', index: 0 } : p.newLevelId ? { kind: 'level' } : { kind: 'summary' });
    });
    // Plan once when the session opens.
  }, []);

  const reviews = useMemo<ReviewRound[]>(() => {
    if (!plan) return [];
    return plan.reviews.flatMap((r) => {
      const entry = content.factIndex.get(r.factId);
      const lesson = content.lessons.get(r.lessonId);
      if (!entry || !lesson) return [];
      return [buildReviewRound(entry.fact, lesson.facts, r.type, seedFrom(`${r.factId}${plan.day}`))];
    });
  }, [plan, content]);

  const afterReviews = () => setPhase(plan?.newLevelId ? { kind: 'level' } : { kind: 'summary' });
  const levelLesson = plan?.newLevelId ? content.lessons.get(plan.newLevelId) : undefined;

  // Skip a phase whose content is missing (for example a review of a lesson that is no longer shipped).
  useEffect(() => {
    if (phase.kind === 'review' && !reviews[phase.index]) afterReviews();
    if (phase.kind === 'level' && !levelLesson) setPhase({ kind: 'summary' });
  }, [phase, reviews, levelLesson]);

  if (phase.kind === 'loading' || !plan) {
    return (
      <p class="loading" role="status">
        Planning today's page…
      </p>
    );
  }

  if (phase.kind === 'review') {
    const rr = reviews[phase.index];
    if (!rr) return null;
    const lesson = content.lessons.get(content.factIndex.get(rr.subjectFactId)?.lessonId ?? '');
    const fact = content.factIndex.get(rr.subjectFactId)?.fact;
    const image = rr.round.type === 'recall' && lesson && fact ? imageForFact(lesson, fact) : undefined;
    return (
      <section class="session" data-testid="session" data-phase="review">
        <StepHeading key={phase.index}>
          Review {phase.index + 1} of {reviews.length}
        </StepHeading>
        {phase.index === 0 && <Host mood="think" line={fillLine(pickLine('reviewIntro', seedFrom(`review${plan.day}`)).text)} size="sm" voice={store.data.profile.voice} />}
        {lesson && <p class="muted">From “{lesson.title}”</p>}
        <Game
          key={phase.index}
          round={rr.round}
          image={image}
          onDone={(p) => {
            const ok = p[rr.subjectFactId] ?? false;
            setReviewScore((s) => ({ right: s.right + (ok ? 1 : 0), total: s.total + 1 }));
            void store.answerReview(rr.subjectFactId, rr.type, ok).then((g) => g.goalMetNow && setGoal(g));
            if (phase.index + 1 < reviews.length) setPhase({ kind: 'review', index: phase.index + 1 });
            else afterReviews();
          }}
        />
      </section>
    );
  }

  if (phase.kind === 'level') {
    const lesson = levelLesson;
    if (!lesson) return null;
    return (
      <section class="session" data-testid="session" data-phase="level">
        <LevelFlow lesson={lesson} onGoal={(g) => g.goalMetNow && setGoal(g)} onFinished={() => setPhase({ kind: 'summary' })} />
      </section>
    );
  }

  return <Summary goal={goal} reviewScore={reviewScore} />;
}

function Summary({ goal, reviewScore }: { goal: GoalResult | null; reviewScore: { right: number; total: number } }) {
  const store = useStore();
  const { streak, daily } = store.data;
  const day = store.today();
  const goalMet = daily?.day === day && daily.goalMet;
  const shown = displayStreak(streak, store.clock.now(), store.clock.timeZone());
  const category = goal?.freezeUsed ? 'freezeUsed' : goal?.milestone ? 'streakMilestone' : 'knock.doneToday';
  const line = fillLine(pickLine(category, seedFrom(`summary${day}`)).text);
  return (
    <section class="session" data-testid="session" data-phase="summary">
      <StepHeading>{goalMet ? "Today's page is done" : 'Session saved'}</StepHeading>
      <Host mood="cheer" line={line} live voice={store.data.profile.voice} />
      <dl class="stats">
        <div>
          <dt>Streak</dt>
          <dd data-testid="summary-streak">
            {shown} {shown === 1 ? 'day' : 'days'}
          </dd>
        </div>
        <div>
          <dt>Freezes</dt>
          <dd>{streak.freezes}</dd>
        </div>
        {reviewScore.total > 0 && (
          <div>
            <dt>Reviews</dt>
            <dd data-testid="summary-reviews">
              {reviewScore.right} of {reviewScore.total} remembered
            </dd>
          </div>
        )}
      </dl>
      <a class="btn btn--primary" href={routes.home}>
        Back to the bookshelf
      </a>
    </section>
  );
}
