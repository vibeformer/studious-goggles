/** Plays the game on screen like a person would, using the lesson JSON as the answer key. */
import { expect, type Page } from '@playwright/test';
import { factById, facts } from './content';

export type MapMode = 'list' | 'keyboard';

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** A button name made of visible text plus an sr-only ": detail" (Chromium may join them with a space). */
export const named = (visible: string, detail: string): RegExp => new RegExp(`^${escape(visible)}\\s*:\\s*${escape(detail)}$`);

/** Solves the current game, presses Check, then Continue, and waits for that game to go away. */
export async function solveGame(page: Page, opts: { map?: MapMode } = {}): Promise<string> {
  const root = page.getByTestId('game');
  await expect(root).toBeVisible();
  const handle = await root.elementHandle();
  const type = (await root.getAttribute('data-game-type')) ?? '';
  const question = (await root.locator('.game__question').first().textContent().catch(() => ''))?.trim() ?? '';
  switch (type) {
    case 'recall': {
      const fact = facts.find((f) => f.recall.question === question);
      if (!fact) throw new Error(`No recall fact for "${question}"`);
      const fill = root.getByRole('textbox');
      if (await fill.count()) await fill.fill(fact.recall.answer);
      else await root.getByRole('radio', { name: fact.recall.answer, exact: true }).check();
      break;
    }
    case 'map': {
      const fact = facts.find((f) => f.map?.prompt === question);
      if (!fact?.map) throw new Error(`No map fact for "${question}"`);
      const target = fact.map.featureId;
      await expect(root.getByTestId('world-map')).toBeVisible();
      if (opts.map === 'keyboard') {
        await root.locator('g[role="radio"][tabindex="0"]').focus();
        await page.keyboard.press('Space');
        const pick = root.locator(`g[role="radio"][data-feature-id="${target}"]`);
        for (let i = 0; i < 8 && (await pick.getAttribute('aria-checked')) !== 'true'; i++) await page.keyboard.press('ArrowRight');
        await expect(pick).toHaveAttribute('aria-checked', 'true');
      } else {
        await root.getByRole('button', { name: 'Use a list instead' }).click();
        await root.locator(`input[data-feature-id="${target}"]`).check();
      }
      break;
    }
    case 'timeline': {
      const order = async () => root.locator('.timeline__item').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.factId!));
      const solution = [...(await order())].sort((a, b) => factById.get(a)!.timeline!.year - factById.get(b)!.timeline!.year);
      for (let target = 0; target < solution.length; target++) {
        while ((await order()).indexOf(solution[target]) > target) {
          await root.getByRole('button', { name: named('Move up', factById.get(solution[target])!.timeline!.event) }).click();
        }
      }
      break;
    }
    case 'connections': {
      const chips = await root.locator('button[data-fact-id]').evaluateAll((els) =>
        els.map((e) => ({ id: (e as HTMLElement).dataset.factId!, text: e.textContent!.trim() })),
      );
      for (const chip of chips) {
        await root.getByRole('button', { name: chip.text, exact: true }).click();
        await root.getByRole('button', { name: `Place in ${factById.get(chip.id)!.connection!.group}`, exact: true }).click();
      }
      break;
    }
    default:
      throw new Error(`Unknown game type "${type}"`);
  }
  await root.getByRole('button', { name: 'Check' }).click();
  await expect(page.getByTestId('game-result')).not.toBeEmpty();
  await root.getByRole('button', { name: 'Continue' }).click();
  await handle?.waitForElementState('hidden');
  return type;
}

/** From the Learn step of a level to its Done step. Returns the game types played. */
export async function playLevel(page: Page, opts: { map?: MapMode; beforeFinish?: () => Promise<void> } = {}): Promise<string[]> {
  const level = page.getByTestId('level');
  await expect(level).toHaveAttribute('data-step', 'learn');
  await page.getByRole('button', { name: 'Play the game' }).click();
  const types: string[] = [];
  while ((await level.getAttribute('data-step')) === 'play') types.push(await solveGame(page, opts));
  await expect(level).toHaveAttribute('data-step', 'why');
  await page.getByTestId('step-why').getByRole('button', { name: 'Continue' }).click();
  await expect(level).toHaveAttribute('data-step', 'use');
  if (opts.beforeFinish) await opts.beforeFinish();
  await page.getByRole('button', { name: 'Finish' }).click();
  await expect(level).toHaveAttribute('data-step', 'done');
  await expect(page.getByRole('heading', { name: 'Level complete' })).toBeVisible();
  return types;
}

/** Onboarding with defaults; optionally turns on (mock) daily knocks. Ends on the first level. */
export async function onboard(page: Page, opts: { knocks?: boolean } = {}): Promise<void> {
  await page.goto('/app/#/onboarding');
  const ob = page.getByTestId('onboarding');
  await page.getByRole('button', { name: "Let's begin" }).click();
  await expect(ob).toHaveAttribute('data-step', 'interests');
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(ob).toHaveAttribute('data-step', 'reminder');
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(ob).toHaveAttribute('data-step', 'knocks');
  if (opts.knocks) {
    await page.getByRole('button', { name: 'Turn on daily knocks' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
  } else {
    await page.getByRole('button', { name: 'Maybe later' }).click();
  }
  await expect(ob).toHaveAttribute('data-step', 'ready');
  await page.getByRole('button', { name: 'Open your first volume' }).click();
  await expect(page.getByTestId('level')).toBeVisible();
}
