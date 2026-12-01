import { expect, test } from '@playwright/test';
import { onboard, playLevel, solveGame } from './helpers/play';

test.use({ timezoneId: 'America/New_York' });

test('a fact learned today comes back tomorrow in a different game, and the streak reaches 2', async ({ page }) => {
  // 09:00 in New York.
  const start = Date.parse('2026-11-23T14:00:00Z');
  await page.clock.install({ time: start });
  await onboard(page);
  await expect(page.getByTestId('level')).toHaveAttribute('data-level-id', 'maps-01');
  await playLevel(page);
  await page.getByRole('link', { name: 'Back to the bookshelf' }).click();
  await expect(page.getByTestId('streak')).toHaveText('1 day');

  // The next civil day.
  await page.clock.setSystemTime(start + 86_400_000);
  await page.reload();
  const today = page.getByTestId('today');
  await expect(today).toContainText(/\d+ reviews?/);
  await today.getByRole('link', { name: 'Start' }).click();

  const session = page.getByTestId('session');
  await expect(session).toHaveAttribute('data-phase', 'review');
  // maps-01 was all recall; its review must use a different game type.
  await expect(page.getByTestId('game')).not.toHaveAttribute('data-game-type', 'recall');
  while ((await session.getAttribute('data-phase')) === 'review') await solveGame(page);

  await expect(session).toHaveAttribute('data-phase', 'level');
  await playLevel(page);
  await page.getByRole('button', { name: "See today's summary" }).click();
  await expect(session).toHaveAttribute('data-phase', 'summary');
  await expect(page.getByTestId('summary-streak')).toHaveText('2 days');
});
