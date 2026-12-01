import { useEffect, useMemo } from 'preact/hooks';
import { PRICING_URL, navigate, routes } from '../../app/router';
import { useContent, useStore } from '../../app/store';
import { brand } from '../../config/brand';
import { seedFrom } from '../../engine/rng';
import { daysAway, displayStreak } from '../../engine/streak';
import { fillLine, pickLine } from '../../host/pick';
import type { LineCategory } from '../../host/lines';
import { MS_PER_DAY, zonedParts } from '../../shared/time';
import type { ListEntry } from '../../storage/db';
import { Button } from '../components/Button';
import { KnockButton } from '../components/KnockButton';
import { KIND_LABEL } from '../components/labels';
import { StepHeading } from '../components/StepHeading';
import { Host } from '../host/Host';

/** A list item older than this, and not done, earns a gentle nudge from the host. */
export const LIST_NUDGE_MS = 3 * MS_PER_DAY;

function greetingCategory(away: number | null, hour: number): LineCategory {
  if (away !== null && away >= 2) {
    if (away >= 30) return 'welcomeBack.day30';
    if (away >= 7) return 'welcomeBack.day7';
    if (away >= 3) return 'welcomeBack.day3';
    return 'welcomeBack.day2';
  }
  return hour < 12 ? 'greeting.morning' : hour < 18 ? 'greeting.afternoon' : 'greeting.evening';
}

export function HomeScreen() {
  const store = useStore();
  const content = useContent();
  const { profile, streak, levels, list, lastActivityAt } = store.data;
  const nowMs = store.clock.now();
  const tz = store.clock.timeZone();
  const day = store.today();

  useEffect(() => {
    if (!profile.onboarded) navigate(routes.onboarding, { replace: true });
  }, [profile.onboarded]);

  const greeting = useMemo(() => {
    const away = lastActivityAt === null ? null : daysAway(lastActivityAt, nowMs, tz);
    const cat = greetingCategory(away, zonedParts(nowMs, tz).hour);
    return fillLine(pickLine(cat, seedFrom(`${cat}${day}`)).text);
    // The greeting changes with the day, not on every render.
  }, [day, lastActivityAt]);

  if (!profile.onboarded) return null;

  const plan = store.previewToday();
  const shown = displayStreak(streak, nowMs, tz);
  const parts = [plan.newLevelId ? '1 new level' : null, plan.reviews.length > 0 ? `${plan.reviews.length} ${plan.reviews.length === 1 ? 'review' : 'reviews'}` : null].filter(Boolean);
  const nudge = list.some((i) => i.doneAt === null && nowMs - i.addedAt > LIST_NUDGE_MS);

  return (
    <div class="home" data-testid="home">
      <StepHeading class="sr-only">{brand.productName}: your bookshelf</StepHeading>
      <section class="home__top">
        <Host mood="greet" line={greeting} voice={profile.voice} />
        <div class="today card" data-testid="today">
          <h2>Today</h2>
          {parts.length > 0 ? (
            <>
              <p class="today__plan">{parts.join(' + ')}</p>
              <a class="btn btn--primary" href={routes.session}>
                Start
              </a>
            </>
          ) : (
            <p class="today__plan">Today's page is done. Replay any volume, or come back tomorrow.</p>
          )}
          <dl class="stats">
            <div>
              <dt>Streak</dt>
              <dd data-testid="streak">
                {shown} {shown === 1 ? 'day' : 'days'}
              </dd>
            </div>
            <div>
              <dt>Freezes</dt>
              <dd data-testid="freezes">
                {streak.freezes} <span class="muted">(each one covers a missed day)</span>
              </dd>
            </div>
          </dl>
          <KnockButton label="Hear a knock now" />
        </div>
      </section>

      <section class="shelf-wrap" aria-labelledby="shelf-title">
        <h2 id="shelf-title">Your bookshelf</h2>
        <ul class="shelf">
          {content.course.chapters.map((ch) => {
            const done = ch.levels.filter((l) => levels[l.id]).length;
            return (
              <li key={ch.id}>
                <a
                  class="volume"
                  href={routes.volume(ch.id)}
                  data-testid={`volume-${ch.id}`}
                  // The name starts with the visible spine text (number and short title) so voice control users can say it.
                  aria-label={`Volume ${ch.order} ${ch.spineTitle}: ${ch.title}, ${done} of ${ch.levels.length} levels complete`}
                >
                  <span class="volume__num" aria-hidden="true">
                    {ch.order}
                  </span>{' '}
                  <span class="volume__title" aria-hidden="true">
                    {ch.spineTitle}
                  </span>
                  <span class="volume__gilding" aria-hidden="true">
                    {ch.levels.map((l) => (
                      <span key={l.id} class={levels[l.id] ? 'seg is-gilded' : 'seg'} />
                    ))}
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
      </section>

      {list.length > 0 && <MyList items={list} nudge={nudge} day={day} />}

      <p class="home__plans">
        <a href={PRICING_URL}>Plans and pricing</a>
      </p>
    </div>
  );
}

function MyList({ items, nudge, day }: { items: ListEntry[]; nudge: boolean; day: number }) {
  const store = useStore();
  const line = useMemo(() => pickLine('list.nudge', seedFrom(`list${day}`)).text, [day]);
  return (
    <section class="my-list card" aria-labelledby="my-list-title" data-testid="my-list">
      <h2 id="my-list-title">My list</h2>
      {nudge && <Host mood="think" line={line} size="sm" />}
      <ul class="my-list__items">
        {items.map((i) => {
          const k = KIND_LABEL[i.kind];
          const done = i.doneAt !== null;
          return (
            <li key={i.key} class={done ? 'my-list__item is-done' : 'my-list__item'} data-testid="list-item">
              <span>
                <cite>{i.title}</cite> <span class="muted">({k.noun})</span>
                {done && <span class="mark mark--ok"> ✓ {k.done}</span>}
              </span>
              <span class="my-list__actions">
                <Button variant="secondary" class="btn--small" onClick={() => void store.setListDone(i.key, !done)}>
                  {done ? `Mark as not ${k.done}` : `Mark as ${k.done}`}
                  <span class="sr-only">: {i.title}</span>
                </Button>
                <Button variant="quiet" class="btn--small" onClick={() => void store.removeFromList(i.key)}>
                  Remove<span class="sr-only">: {i.title}</span>
                </Button>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
