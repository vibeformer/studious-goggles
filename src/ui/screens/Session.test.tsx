// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { cleanup, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import { DAY_MS, realContent, testClock } from '../../app/test-content';
import { learnFact } from '../../engine/srs';
import { initialStreak, recordGoal } from '../../engine/streak';
import { civilDayNumber } from '../../shared/time';
import { deleteAllData, getAllFacts, getAllLevels, writeProgress } from '../../storage/db';
import { keyboard } from '../games/test-utils';
import { SessionScreen } from './Session';
import { renderScreen } from './test-render';
import { solveGame } from './test-solve';

afterEach(async () => {
  cleanup();
  await deleteAllData();
});

describe('Session', () => {
  it('plays the due review first, in a new game type, then the new level, then the summary', async () => {
    const content = realContent();
    const clock = testClock();
    const yesterday = clock.now() - DAY_MS;
    const yDay = civilDayNumber(yesterday, clock.timeZone());
    // Yesterday: maps-01 done; one of its facts (shown as recall) is due today.
    await writeProgress({
      levels: { 'maps-01': { completedAt: yesterday, day: yDay, correct: 5, total: 5 } },
      facts: [learnFact('maps-01-f5', 'maps-01', 'recall', yDay)],
      streak: recordGoal(initialStreak(), yesterday, clock.timeZone()),
      lastActivityAt: yesterday,
    });

    renderScreen(<SessionScreen />, { content, clock });
    const kb = keyboard();

    expect(await screen.findByRole('heading', { name: 'Review 1 of 1' })).toBeTruthy();
    expect(screen.getByTestId('session').dataset.phase).toBe('review');
    expect(screen.getByTestId('game').dataset.gameType).toBe('map');
    await solveGame(kb, content);

    // The new level: maps-02.
    const level = await screen.findByTestId('level');
    expect(level.dataset.levelId).toBe('maps-02');
    await kb.press(screen.getByRole('button', { name: 'Play the game' }));
    for (let i = 0; i < content.lessons.get('maps-02')!.play.factIds.length; i++) await solveGame(kb, content);
    await screen.findByRole('heading', { name: 'Why it matters' });
    await kb.press(screen.getByRole('button', { name: 'Continue' }));
    await kb.press(screen.getByRole('button', { name: 'Finish' }));
    await kb.press(screen.getByRole('button', { name: "See today's summary" }));

    expect(await screen.findByRole('heading', { name: "Today's page is done" })).toBeTruthy();
    expect(screen.getByTestId('summary-streak').textContent).toBe('2 days');
    expect(screen.getByTestId('summary-reviews').textContent).toBe('1 of 1 remembered');

    const f5 = (await getAllFacts())['maps-01-f5'];
    expect(f5).toMatchObject({ stage: 1, lastType: 'map', reviews: 1 });
    expect(Object.keys(await getAllLevels()).sort()).toEqual(['maps-01', 'maps-02']);
  });
});
