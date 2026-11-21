// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { realContent } from '../../app/test-content';
import { buildTimelineRound, type TimelineRound } from '../../engine/rounds';
import { keyboard } from './test-utils';
import { TimelineGame } from './TimelineGame';

const lesson = realContent().lessons.get('maps-03')!;

/** A seed whose shuffle is not already the solution. */
function shuffledRound(): TimelineRound {
  for (let seed = 1; seed < 100; seed++) {
    const r = buildTimelineRound(lesson.facts, seed);
    if (r.items.map((i) => i.factId).join() !== r.solution.join()) return r;
  }
  throw new Error('no shuffled seed');
}

const order = () => [...document.querySelectorAll<HTMLLIElement>('.timeline__item')].map((li) => li.dataset.factId);

afterEach(cleanup);

describe('TimelineGame', () => {
  it('is put in order with Move up buttons alone, and every move is announced', async () => {
    const round = shuffledRound();
    const onDone = vi.fn();
    render(<TimelineGame round={round} onDone={onDone} />);
    expect(document.querySelector('[data-game-type="timeline"]')).toBeTruthy();
    const kb = keyboard();
    const event = (id: string) => round.items.find((i) => i.factId === id)!.event;

    for (let target = 0; target < round.solution.length; target++) {
      const id = round.solution[target];
      while (order().indexOf(id) > target) {
        await kb.press(screen.getByRole('button', { name: `Move up: ${event(id)}` }));
        expect(document.body.textContent).toContain(`Moved "${event(id)}" up to position ${order().indexOf(id) + 1}`);
      }
    }
    expect(order()).toEqual(round.solution);
    await kb.press(screen.getByRole('button', { name: 'Check' }));
    const live = screen.getByTestId('game-result');
    expect(live.textContent).toContain('Correct!');
    expect(live.textContent).toContain('Every event is in the right place.');
    await kb.press(screen.getByRole('button', { name: 'Continue' }));
    expect(onDone).toHaveBeenCalledWith(Object.fromEntries(round.solution.map((id) => [id, true])));
  });

  it('keeps focus on the moved item and grades a wrong order', async () => {
    const round = shuffledRound();
    const onDone = vi.fn();
    render(<TimelineGame round={round} onDone={onDone} />);
    const kb = keyboard();
    const first = round.items[0];
    const down = screen.getByRole('button', { name: `Move down: ${first.event}` });
    expect(within(down.closest('li')!).getByRole('button', { name: `Move up: ${first.event}` }).hasAttribute('disabled')).toBe(true);
    await kb.press(down);
    expect(order()[1]).toBe(first.factId);
    expect((document.activeElement as HTMLElement).dataset.factId).toBe(first.factId);
    await kb.press(down);
    await kb.press(screen.getByRole('button', { name: 'Check' }));
    const text = screen.getByTestId('game-result').textContent!;
    const right = round.solution.filter((id, i) => order()[i] === id).length;
    if (right < round.solution.length) {
      expect(text).toContain('Not quite.');
      expect(text).toContain(`${right} of ${round.solution.length} events are in the right place`);
    }
    await kb.press(screen.getByRole('button', { name: 'Continue' }));
    expect(Object.keys(onDone.mock.calls[0][0]).sort()).toEqual([...round.solution].sort());
  });
});
