/** Test-only: solves whatever game is on screen, with the keyboard alone, using the lesson content as the answer key. */
import { screen } from '@testing-library/preact';
import type { AppContent } from '../../app/content';
import type { Fact } from '../../content/schema';
import { keyboard } from '../games/test-utils';

type Kb = ReturnType<typeof keyboard>;

const allFacts = (c: AppContent): Fact[] => [...c.factIndex.values()].map((e) => e.fact);

/** Plays the current game. `wrong` picks a wrong answer where the game allows it simply (recall, map). */
export async function solveGame(kb: Kb, content: AppContent, opts: { wrong?: boolean } = {}): Promise<void> {
  const root = await screen.findByTestId('game');
  const type = root.dataset.gameType;
  const question = root.querySelector('.game__question')?.textContent?.trim() ?? '';
  const facts = allFacts(content);
  switch (type) {
    case 'recall': {
      const fact = facts.find((f) => f.recall.question === question)!;
      const pick = opts.wrong ? fact.recall.options.find((o) => o !== fact.recall.answer)! : fact.recall.answer;
      await kb.press(screen.getByRole('radio', { name: pick }), ' ');
      break;
    }
    case 'map': {
      const fact = facts.find((f) => f.map?.prompt === question)!;
      await screen.findByTestId('world-map');
      await kb.press(screen.getByRole('button', { name: 'Use a list instead' }));
      const radios = screen.getAllByRole('radio') as HTMLInputElement[];
      const pick = radios.find((r) => (r.dataset.featureId === fact.map!.featureId) !== !!opts.wrong)!;
      await kb.press(pick, ' ');
      break;
    }
    case 'connections': {
      const byId = new Map(facts.map((f) => [f.id, f]));
      for (const chip of [...root.querySelectorAll<HTMLButtonElement>('button[data-fact-id]')]) {
        const group = byId.get(chip.dataset.factId!)!.connection!.group;
        await kb.press(screen.getByRole('button', { name: chip.textContent! }));
        await kb.press(screen.getByRole('button', { name: `Place in ${group}` }));
      }
      break;
    }
    case 'timeline': {
      const byId = new Map(facts.map((f) => [f.id, f]));
      const order = () => [...root.querySelectorAll<HTMLLIElement>('.timeline__item')].map((li) => li.dataset.factId!);
      const solution = order().sort((a, b) => byId.get(a)!.timeline!.year - byId.get(b)!.timeline!.year);
      for (let target = 0; target < solution.length; target++) {
        while (order().indexOf(solution[target]) > target) {
          await kb.press(screen.getByRole('button', { name: `Move up: ${byId.get(solution[target])!.timeline!.event}` }));
        }
      }
      break;
    }
    default:
      throw new Error(`Unknown game ${type}`);
  }
  await kb.press(screen.getByRole('button', { name: 'Check' }));
  await kb.press(screen.getByRole('button', { name: 'Continue' }));
}
