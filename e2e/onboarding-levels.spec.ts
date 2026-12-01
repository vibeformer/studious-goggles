import { expect, test } from '@playwright/test';
import { lesson } from './helpers/content';
import { onboard, playLevel } from './helpers/play';

test('onboarding with knocks, then a level of every game type, streak 1, and 4 of 5 on the maps spine', async ({ page }) => {
  await onboard(page, { knocks: true });
  const level = page.getByTestId('level');
  const expected: [string, string][] = [
    ['maps-01', 'recall'],
    ['maps-02', 'map'],
    ['maps-03', 'timeline'],
    ['maps-04', 'connections'],
  ];
  for (const [i, [id, type]] of expected.entries()) {
    await expect(level).toHaveAttribute('data-level-id', id);
    await expect(page.getByRole('heading', { level: 1, name: lesson(id).title })).toBeVisible();
    // The map is played with the keyboard on the SVG itself (the list alternative is covered elsewhere).
    const types = await playLevel(page, { map: 'keyboard' });
    expect(new Set(types)).toEqual(new Set([type]));
    await expect(page.getByTestId('score')).toHaveText(/^You got (\d+) of \1 right\.$/);
    if (i === 0) await expect(page.getByTestId('goal-met')).toContainText('Streak: 1 day');
    if (i < expected.length - 1) await page.getByRole('link', { name: `Next level: ${lesson(expected[i + 1][0]).title}` }).click();
  }
  await page.getByRole('link', { name: 'Back to the bookshelf' }).click();
  await expect(page.getByTestId('streak')).toHaveText('1 day');
  await expect(page.getByTestId('volume-maps')).toHaveAttribute('aria-label', /4 of 5 levels complete$/);
});
