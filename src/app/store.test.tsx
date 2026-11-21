// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act, cleanup, render, waitFor } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import { OffPushApi } from '../push/api';
import { civilDayNumber } from '../shared/time';
import { deleteAllData, getAllFacts, getStreak } from '../storage/db';
import { StoreProvider, useStore, type Store } from './store';
import { DAY_MS, realContent, testClock } from './test-content';

const content = realContent();
const allRight = (levelId: string) => Object.fromEntries(content.lessons.get(levelId)!.facts.map((f) => [f.id, true]));

function mount(clock = testClock()) {
  const ref: { current: Store | null } = { current: null };
  function Probe() {
    ref.current = useStore();
    return null;
  }
  const view = render(
    <StoreProvider clock={clock} api={new OffPushApi(async () => {})} loadContent={async () => content}>
      <Probe />
    </StoreProvider>,
  );
  const ready = async () => {
    await waitFor(() => expect(ref.current?.status).toBe('ready'));
    return ref.current!;
  };
  return { ref, view, clock, ready };
}

afterEach(async () => {
  cleanup();
  await deleteAllData();
});

describe('store', () => {
  it('completing maps-01 sets the streak to 1 and schedules its facts for the next civil day', async () => {
    const { clock, ready } = mount();
    const store = await ready();
    const today = civilDayNumber(clock.now(), clock.timeZone());
    const before = store.previewToday();
    expect(before.newLevelId).toBe('maps-01');
    expect(before.reviews).toEqual([]);

    let result!: Awaited<ReturnType<Store['completeLevel']>>;
    await act(async () => {
      result = await store.completeLevel('maps-01', allRight('maps-01'));
    });
    expect(result.goalMetNow).toBe(true);
    expect(result.streak.count).toBe(1);
    expect((await getStreak()).count).toBe(1);

    const facts = Object.values(await getAllFacts());
    expect(facts.map((f) => f.factId).sort()).toEqual(content.lessons.get('maps-01')!.facts.map((f) => f.id).sort());
    for (const f of facts) {
      expect(f.dueDay).toBe(today + 1);
      expect(f.lastType).toBe('recall');
    }
  });

  it('plans the next day: reviews in a type other than recall, then maps-02', async () => {
    const { ref, clock, ready } = mount();
    const store = await ready();
    await act(async () => {
      await store.completeLevel('maps-01', allRight('maps-01'));
    });
    clock.advance(DAY_MS);
    let plan!: Awaited<ReturnType<Store['startToday']>>;
    await act(async () => {
      plan = await ref.current!.startToday();
    });
    expect(plan.reviews.length).toBe(5);
    for (const r of plan.reviews) {
      expect(r.lessonId).toBe('maps-01');
      expect(r.type).not.toBe('recall');
    }
    expect(plan.newLevelId).toBe('maps-02');

    // Reviews alone do not finish the day while a new level is waiting.
    for (const r of plan.reviews) {
      await act(async () => {
        const g = await ref.current!.answerReview(r.factId, r.type, true);
        expect(g.goalMetNow).toBe(false);
      });
    }
    let done!: Awaited<ReturnType<Store['completeLevel']>>;
    await act(async () => {
      done = await ref.current!.completeLevel('maps-02', allRight('maps-02'));
    });
    expect(done.goalMetNow).toBe(true);
    expect(done.streak.count).toBe(2);
    const f1 = (await getAllFacts())['maps-01-f1'];
    expect(f1.stage).toBe(1);
    expect(f1.lastType).not.toBe('recall');
  });

  it('saves the profile and deletes everything', async () => {
    const { ref, ready } = mount();
    await ready();
    await act(async () => {
      await ref.current!.saveProfile({ interests: ['history'], onboarded: true });
    });
    expect(ref.current!.data.profile.interests).toEqual(['history']);
    localStorage.setItem('kk-mock-push', '{}');
    localStorage.setItem('other', 'kept');
    await act(async () => {
      await ref.current!.deleteEverything();
    });
    expect(ref.current!.data.profile.onboarded).toBe(false);
    expect(localStorage.getItem('kk-mock-push')).toBeNull();
    expect(localStorage.getItem('other')).toBe('kept');
  });
});
