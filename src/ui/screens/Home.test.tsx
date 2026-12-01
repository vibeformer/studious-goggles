// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { cleanup, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DAY_MS, imageContent, realContent, testClock } from '../../app/test-content';
import { brand } from '../../config/brand';
import { linesFor } from '../../host/lines';
import { defaultProfile, deleteAllData, getList, putListItem, putProfile, writeProgress } from '../../storage/db';
import { keyboard } from '../games/test-utils';
import { HomeScreen } from './Home';
import { LevelScreen } from './Level';
import { renderScreen } from './test-render';
import { solveGame } from './test-solve';

const onboarded = () => putProfile({ ...defaultProfile('Europe/London'), onboarded: true });

beforeEach(() => {
  location.hash = '#/';
});

afterEach(async () => {
  cleanup();
  await deleteAllData();
});

describe('Home', () => {
  it('shows the bookshelf, the Today card, the streak, and a greeting', async () => {
    await onboarded();
    const content = realContent();
    await writeProgress({ levels: { 'maps-01': { completedAt: 1, day: 1, correct: 5, total: 5 }, 'maps-02': { completedAt: 2, day: 1, correct: 4, total: 4 } } });
    renderScreen(<HomeScreen />, { content, clock: testClock() });
    const volume = await screen.findByRole('link', { name: 'Volume 1 Maps: Reading a World Map, 2 of 5 levels complete' });
    expect(volume.getAttribute('href')).toBe('#/volume/maps');
    expect(volume.querySelectorAll('.seg.is-gilded')).toHaveLength(2);
    expect(volume.querySelectorAll('.seg')).toHaveLength(5);
    expect(screen.getByTestId('today').textContent).toContain('1 new level');
    expect(screen.getByRole('link', { name: 'Start' }).getAttribute('href')).toBe('#/session');
    expect(screen.getByTestId('streak').textContent).toBe('0 days');
    expect(screen.getByTestId('freezes').textContent).toContain('1');
    const greetings = linesFor('greeting.morning').map((l) => l.text.replaceAll('{host}', brand.hostName));
    expect(greetings).toContain(screen.getByTestId('host').querySelector('.host__bubble')!.textContent);
  });

  it('knocks in the app when notifications are not allowed', async () => {
    await onboarded();
    const content = realContent();
    renderScreen(<HomeScreen />, { content, clock: testClock() });
    const kb = keyboard();
    const knock = await screen.findByRole('button', { name: 'Hear a knock now' });
    // The screen heading takes focus on mount; wait for it, as a person would.
    await waitFor(() => expect(document.activeElement?.tagName).toBe('H1'));
    await kb.press(knock);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByTestId('host').dataset.mood).toBe('knock');
    expect(dialog.textContent).toContain(content.lessons.get('maps-01')!.teaser!.question);
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    await kb.user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Hear a knock now' }));
  });

  it('sends first-time visitors to onboarding', async () => {
    renderScreen(<HomeScreen />, { content: realContent(), clock: testClock() });
    await waitFor(() => expect(location.hash).toBe('#/onboarding'));
  });
});

describe('My list', () => {
  it('adds a recommended title from a level, keeps it after a reload, marks it done, and is cleared by deleteAllData', async () => {
    await onboarded();
    const content = imageContent();
    const clock = testClock();
    const kb = keyboard();
    const level = renderScreen(<LevelScreen id="demo-01" />, { content, clock });
    await kb.press(await screen.findByRole('button', { name: 'Play the game' }));
    for (let i = 0; i < 4; i++) await solveGame(kb, content);
    await screen.findByRole('heading', { name: 'Why it matters' });
    await kb.press(screen.getByRole('button', { name: 'Continue' }));

    const rec = screen.getByTestId('recommend');
    expect(rec.textContent).toContain('Something to look at');
    expect(rec.textContent).toContain('Water Lilies');
    expect(rec.textContent).toContain('What colour is the water?');
    await kb.press(within(rec).getByRole('button', { name: 'Add to my list' }));
    expect(await within(rec).findByRole('button', { name: 'On my list ✓' })).toBeTruthy();
    expect(rec.textContent).toContain('Added Water Lilies to My list.');
    level.unmount();

    // A fresh store reads My list back from IndexedDB.
    renderScreen(<HomeScreen />, { content, clock });
    // Re-query the section each time: Home can re-render it while the store finishes loading,
    // and a node captured earlier may be detached by then.
    const markSeen = await screen.findByRole('button', { name: 'Mark as seen: Water Lilies' });
    const list = screen.getByTestId('my-list');
    expect(within(list).getByRole('heading', { name: 'My list' })).toBeTruthy();
    expect(list.textContent).toContain('Water Lilies');
    await kb.press(markSeen);
    await waitFor(
      () => expect(screen.getByRole('button', { name: 'Mark as not seen: Water Lilies' })).toBeTruthy(),
      { timeout: 5000 },
    );
    expect(screen.getByTestId('my-list').textContent).toContain('✓ seen');
    const [item] = await getList();
    expect(item.doneAt).toBe(clock.now());

    await deleteAllData();
    expect(await getList()).toEqual([]);
  });

  it('nudges gently about an item waiting more than three days, and can remove it', async () => {
    await onboarded();
    const clock = testClock();
    await putListItem({ title: 'Water Lilies', kind: 'painting', lessonId: 'demo-01', addedAt: clock.now() - 4 * DAY_MS, doneAt: null });
    renderScreen(<HomeScreen />, { content: imageContent(), clock });
    const list = await screen.findByTestId('my-list');
    const nudge = within(list).getByTestId('host').querySelector('.host__bubble')!.textContent;
    expect(linesFor('list.nudge').map((l) => l.text)).toContain(nudge);
    await keyboard().press(within(list).getByRole('button', { name: 'Remove: Water Lilies' }));
    await waitFor(() => expect(screen.queryByTestId('my-list')).toBeNull());
    expect(await getList()).toEqual([]);
  });
});
