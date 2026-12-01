import { expect, test } from '@playwright/test';
import { brand } from '../src/config/brand';
import { lesson } from './helpers/content';
import { onboard } from './helpers/play';

test('"Knock now" shows a service-worker notification from the host with the next teaser', async ({ page }) => {
  await onboard(page, { knocks: true });
  await page.goto('/app/#/settings');
  await expect(page.getByTestId('knock-schedule')).toContainText('Daily knock at');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.getByRole('button', { name: 'Knock now' }).click();
  await expect(page.getByTestId('knock-status')).toContainText('Knock');

  const shown = async () =>
    page.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready;
      return (await reg.getNotifications()).map((n) => ({ title: n.title, body: n.body }));
    });
  await expect.poll(async () => (await shown()).length, { timeout: 15_000 }).toBeGreaterThan(0);
  const [n] = await shown();
  expect(n.title).toContain(brand.hostName);
  // Nothing is played yet, so the next level is maps-01 and the body is its teaser question.
  expect(n.body).toBe(lesson('maps-01').teaser!.question);
});
