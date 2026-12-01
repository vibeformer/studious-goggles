import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { onboard, solveGame } from './helpers/play';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

async function expectNoViolations(page: Page, screen: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  const summary = violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
  expect(summary, `axe violations on ${screen}`).toEqual([]);
}

test('landing and pricing pages', async ({ page }) => {
  await page.goto('/');
  await expectNoViolations(page, 'landing');
  await page.goto('/pricing.html');
  await expectNoViolations(page, 'pricing');
});

test('onboarding steps, home, settings, and credits', async ({ page }) => {
  await page.goto('/app/#/onboarding');
  const ob = page.getByTestId('onboarding');
  const steps: [string, string][] = [
    ['welcome', "Let's begin"],
    ['interests', 'Next'],
    ['reminder', 'Next'],
    ['knocks', 'Maybe later'],
  ];
  for (const [step, next] of steps) {
    await expect(ob).toHaveAttribute('data-step', step);
    await expectNoViolations(page, `onboarding ${step}`);
    await page.getByRole('button', { name: next }).click();
  }
  await expect(ob).toHaveAttribute('data-step', 'ready');
  await expectNoViolations(page, 'onboarding ready');
  await page.getByRole('button', { name: 'Open your first volume' }).click();
  await expect(page.getByTestId('level')).toBeVisible();

  await page.goto('/app/#/');
  await expect(page.getByTestId('home')).toBeVisible();
  await expectNoViolations(page, 'home');
  await page.goto('/app/#/settings');
  await expect(page.getByTestId('settings')).toBeVisible();
  await expectNoViolations(page, 'settings');
  await page.goto('/app/#/credits');
  await expect(page.getByTestId('credits')).toBeVisible();
  await expectNoViolations(page, 'credits');
});

test('every game type, its result, and the Done step', async ({ page }) => {
  await onboard(page);
  for (const [id, type] of [
    ['maps-01', 'recall'],
    ['maps-02', 'map'],
    ['maps-03', 'timeline'],
    ['maps-04', 'connections'],
  ]) {
    await page.goto(`/app/#/level/${id}`);
    await expect(page.getByTestId('level')).toHaveAttribute('data-level-id', id);
    await expectNoViolations(page, `${id} learn`);
    await page.getByRole('button', { name: 'Play the game' }).click();
    const game = page.getByTestId('game');
    await expect(game).toHaveAttribute('data-game-type', type);
    if (type === 'map') {
      await expect(game.getByTestId('world-map')).toBeVisible();
      await expectNoViolations(page, 'map game');
      await game.getByRole('button', { name: 'Use a list instead' }).click();
      await expectNoViolations(page, 'map game, list mode');
      await game.getByRole('button', { name: 'Use a list instead' }).click();
    } else {
      await expectNoViolations(page, `${type} game`);
    }
    if (id === 'maps-04') {
      // Finish this level: the result, Why it matters, Use it, and Done.
      const level = page.getByTestId('level');
      while ((await level.getAttribute('data-step')) === 'play') await solveGame(page);
      await expectNoViolations(page, 'why it matters');
      await page.getByTestId('step-why').getByRole('button', { name: 'Continue' }).click();
      await expectNoViolations(page, 'use it');
      await page.getByRole('button', { name: 'Finish' }).click();
      await expect(page.getByRole('heading', { name: 'Level complete' })).toBeVisible();
      await expectNoViolations(page, 'done');
    }
  }
});

test('a game after Check shows the graded result accessibly', async ({ page }) => {
  await onboard(page);
  await page.getByRole('button', { name: 'Play the game' }).click();
  const game = page.getByTestId('game');
  await game.getByRole('radio').first().check();
  await game.getByRole('button', { name: 'Check' }).click();
  await expect(page.getByTestId('game-result')).not.toBeEmpty();
  await expectNoViolations(page, 'recall result');
});
