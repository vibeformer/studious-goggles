// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { realContent } from '../../app/test-content';
import { buildConnectionsRound } from '../../engine/rounds';
import { ConnectionsGame } from './ConnectionsGame';
import { keyboard } from './test-utils';

const lesson = realContent().lessons.get('maps-04')!;
const round = buildConnectionsRound(lesson.facts, 3);

afterEach(cleanup);

describe('ConnectionsGame', () => {
  it('is solved with the keyboard: select an item, then its group', async () => {
    const onDone = vi.fn();
    render(<ConnectionsGame round={round} onDone={onDone} />);
    expect(document.querySelector('[data-game-type="connections"]')).toBeTruthy();
    const kb = keyboard();
    await kb.press(screen.getByRole('button', { name: 'Check' }));
    expect(screen.getByTestId('game-result').textContent).toContain(`Place every item first: ${round.items.length} left.`);

    for (const item of round.items) {
      const chip = screen.getByRole('button', { name: item.item, pressed: false });
      await kb.press(chip);
      expect(chip.getAttribute('aria-pressed')).toBe('true');
      expect(document.body.textContent).toContain(`Selected ${item.item}. Now choose a group.`);
      await kb.press(screen.getByRole('button', { name: `Place in ${round.solution[item.factId]}` }));
      expect(document.body.textContent).toContain(`Placed ${item.item} in ${round.solution[item.factId]}.`);
    }
    await kb.press(screen.getByRole('button', { name: 'Check' }));
    const live = screen.getByTestId('game-result');
    expect(live.textContent).toContain('Correct!');
    expect(live.textContent).toContain('Every item is in its group.');
    await kb.press(screen.getByRole('button', { name: 'Continue' }));
    expect(onDone).toHaveBeenCalledWith(Object.fromEntries(round.items.map((i) => [i.factId, true])));
  });

  it('lets a placed item be removed, and grades a wrong group', async () => {
    const onDone = vi.fn();
    render(<ConnectionsGame round={round} onDone={onDone} />);
    const kb = keyboard();
    const [wrong, ...rest] = round.items;
    const otherGroup = round.groups.find((g) => g !== round.solution[wrong.factId])!;
    await kb.press(screen.getByRole('button', { name: wrong.item }));
    await kb.press(screen.getByRole('button', { name: `Place in ${round.solution[wrong.factId]}` }));
    await kb.press(screen.getByRole('button', { name: `Remove ${wrong.item}` }));
    expect(document.body.textContent).toContain(`Removed ${wrong.item}. It is back in the list.`);
    await kb.press(screen.getByRole('button', { name: wrong.item }));
    await kb.press(screen.getByRole('button', { name: `Place in ${otherGroup}` }));
    for (const item of rest) {
      await kb.press(screen.getByRole('button', { name: item.item }));
      await kb.press(screen.getByRole('button', { name: `Place in ${round.solution[item.factId]}` }));
    }
    await kb.press(screen.getByRole('button', { name: 'Check' }));
    const text = screen.getByTestId('game-result').textContent!;
    expect(text).toContain('Not quite.');
    expect(text).toContain(`${round.items.length - 1} of ${round.items.length} items are in the right group.`);
    expect(screen.getByText(`✗ belongs in ${round.solution[wrong.factId]}`, { exact: false })).toBeTruthy();
    await kb.press(screen.getByRole('button', { name: 'Continue' }));
    expect(onDone.mock.calls[0][0][wrong.factId]).toBe(false);
  });
});
