// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { cleanup, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import { imageContent, realContent, testClock, TEST_IMAGE } from '../../app/test-content';
import { deleteAllData, getAllLevels, getStreak } from '../../storage/db';
import { keyboard } from '../games/test-utils';
import { CreditsScreen } from './Credits';
import { LevelScreen } from './Level';
import { renderScreen } from './test-render';
import { solveGame } from './test-solve';

afterEach(async () => {
  cleanup();
  await deleteAllData();
});

describe('Level', () => {
  it('plays maps-01 from Learn to Done with the keyboard alone', async () => {
    const content = realContent();
    const lesson = content.lessons.get('maps-01')!;
    renderScreen(<LevelScreen id="maps-01" />, { content, clock: testClock() });
    const kb = keyboard();

    // Learn: focus lands on the step heading; sources link to the pinned revision.
    const heading = await screen.findByRole('heading', { level: 1, name: lesson.title });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    const source = screen.getAllByRole('link', { name: /Continent/ })[0] as HTMLAnchorElement;
    expect(source.href).toBe(lesson.claims[0].citation.url);
    expect(source.href).toContain('oldid=');
    expect(source.rel).toBe('noopener noreferrer');
    await kb.press(screen.getByRole('button', { name: 'Play the game' }));

    // Play: five recall questions, one wrong.
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'Play' }));
    for (let i = 0; i < lesson.play.factIds.length; i++) {
      if (i > 0) expect(document.activeElement?.textContent).toBe(`Question ${i + 1} of ${lesson.play.factIds.length}`);
      await solveGame(kb, content, { wrong: i === 2 });
    }

    // Why it matters -> Use it -> Done.
    const why = await screen.findByRole('heading', { name: 'Why it matters' });
    await waitFor(() => expect(document.activeElement).toBe(why));
    expect(screen.getByText(lesson.whyItMatters.text)).toBeTruthy();
    await kb.press(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByRole('heading', { name: 'Use it in conversation' })).toBeTruthy();
    expect(screen.getByText(lesson.useIt.text)).toBeTruthy();
    await kb.press(screen.getByRole('button', { name: 'Copy' }));
    expect(await screen.findByText(/Copying isn't available here|Copied/)).toBeTruthy();
    await kb.press(screen.getByRole('button', { name: 'Finish' }));

    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Level complete' }));
    expect(screen.getByTestId('score').textContent).toBe('You got 4 of 5 right.');
    expect(screen.getByTestId('goal-met').textContent).toContain('Streak: 1 day');
    const attribution = screen.getByTestId('attribution');
    expect(attribution.textContent).toContain('Text adapted from Wikipedia: Continent (CC BY-SA 4.0).');
    for (const a of within(attribution).getAllByRole('link') as HTMLAnchorElement[]) expect(a.rel).toBe('noopener noreferrer');
    expect(screen.getByTestId('review-status').textContent).toBe('Fact-check: quotes verified against the cited revisions · Human review: pending');
    expect(screen.getByRole('link', { name: `Next level: ${content.course.chapters[0].levels[1].title}` }).getAttribute('href')).toBe('#/level/maps-02');

    expect((await getAllLevels())['maps-01']).toMatchObject({ correct: 4, total: 5 });
    expect((await getStreak()).count).toBe(1);
  });

  it('shows lesson artworks with alt text and a visible credit, on the Learn step, recall cards, and Credits', async () => {
    const content = imageContent();
    const view = renderScreen(<LevelScreen id="demo-01" />, { content, clock: testClock() });
    const kb = keyboard();
    const img = (await screen.findByRole('img', { name: TEST_IMAGE.alt })) as HTMLImageElement;
    expect(img.getAttribute('loading')).toBe('lazy');
    expect(img.getAttribute('src')).toBe('/art/commons/water-lilies.jpg');
    const credit = screen.getByTestId('artwork');
    for (const part of ['Water Lilies', 'A painter', '1906', 'PD-Art']) expect(credit.textContent).toContain(part);
    const link = within(credit).getByRole('link', { name: /Wikimedia Commons/ }) as HTMLAnchorElement;
    expect(link.href).toBe(TEST_IMAGE.credit.commonsUrl);
    expect(link.rel).toBe('noopener noreferrer');

    await kb.press(screen.getByRole('button', { name: 'Play the game' }));
    expect(within(screen.getByTestId('game')).getByRole('img', { name: TEST_IMAGE.alt })).toBeTruthy();
    view.unmount();

    renderScreen(<CreditsScreen />, { content, clock: testClock() });
    const art = await screen.findByTestId('credits-images');
    expect(within(art).getByRole('img', { name: TEST_IMAGE.alt })).toBeTruthy();
    expect(art.textContent).toContain('Water Lilies');
    expect(art.textContent).toContain('PD-Art');
  });
});
