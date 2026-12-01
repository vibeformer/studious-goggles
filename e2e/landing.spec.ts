import { expect, test } from '@playwright/test';
import { brand } from '../src/config/brand';
import { lesson } from './helpers/content';

test('the landing page opens straight into a playable first level', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(new RegExp(brand.productName));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(brand.tagline);
  await expect(page.locator('.shelf .spine')).toHaveCount(5);
  await page.getByRole('link', { name: 'Open the app' }).first().click();
  await expect(page.getByTestId('level')).toHaveAttribute('data-level-id', 'maps-01');
  await expect(page.getByRole('heading', { level: 1, name: lesson('maps-01').title })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play the game' })).toBeEnabled();
});

test('the pricing page shows the plans, a disabled checkout, and the preview banner', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Pricing' }).first().click();
  await expect(page).toHaveURL(/pricing\.html$/);
  await expect(page.getByText('Preview build: every feature is unlocked for free.')).toBeVisible();
  await expect(page.getByText('$5 / month')).toBeVisible();
  await expect(page.getByText(/\$40 a year/).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Checkout coming soon' })).toBeDisabled();
});
