import { expect, test } from '@playwright/test';
import { onboard, playLevel } from './helpers/play';

test('after the first load the app works offline: onboarding and maps-01 to Done', async ({ page, context }) => {
  await page.goto('/app/');
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, { timeout: 30_000 });
  await context.setOffline(true);
  await page.reload();
  await onboard(page);
  await expect(page.getByTestId('level')).toHaveAttribute('data-level-id', 'maps-01');
  await playLevel(page);
  await expect(page.getByTestId('attribution')).toContainText('CC BY-SA 4.0');
});
