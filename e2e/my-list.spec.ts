import { expect, test } from '@playwright/test';
import { lesson } from './helpers/content';
import { named, onboard, playLevel } from './helpers/play';

test('a classic film from a films level goes on My list, survives a reload, and can be marked watched', async ({ page }) => {
  const films = lesson('films-01');
  const title = films.recommend!.title;
  await onboard(page);
  await page.goto('/app/#/level/films-01');
  await expect(page.getByTestId('level')).toHaveAttribute('data-level-id', 'films-01');
  await playLevel(page, {
    beforeFinish: async () => {
      const rec = page.getByTestId('recommend');
      await expect(rec).toContainText(title);
      await rec.getByRole('button', { name: 'Add to my list' }).click();
      await expect(rec.getByRole('button', { name: 'On my list ✓' })).toBeVisible();
    },
  });

  await page.goto('/app/#/');
  await page.reload();
  const item = page.getByTestId('my-list').getByTestId('list-item').filter({ hasText: title });
  await expect(item).toBeVisible();
  await item.getByRole('button', { name: named('Mark as watched', title) }).click();
  await expect(item).toHaveClass(/is-done/);
  await expect(item.getByRole('button', { name: named('Mark as not watched', title) })).toBeVisible();
});
