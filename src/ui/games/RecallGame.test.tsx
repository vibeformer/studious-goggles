// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { realContent } from '../../app/test-content';
import { buildRecallRound } from '../../engine/rounds';
import { RecallGame } from './RecallGame';
import { keyboard } from './test-utils';

const lesson = realContent().lessons.get('maps-01')!;
const fact = lesson.facts.find((f) => f.id === 'maps-01-f1')!;

afterEach(cleanup);

function setup(round = buildRecallRound(fact, 7)) {
  const onDone = vi.fn();
  render(<RecallGame round={round} onDone={onDone} />);
  return { onDone, kb: keyboard(), root: document.querySelector('[data-game-type="recall"]')! };
}

describe('RecallGame', () => {
  it('is completed with the keyboard and grades a right answer', async () => {
    const { onDone, kb, root } = setup();
    expect(root).toBeTruthy();
    expect(screen.getByRole('group', { name: fact.recall.question })).toBeTruthy();
    await kb.press(screen.getByRole('radio', { name: 'Asia' }), ' ');
    expect((screen.getByRole('radio', { name: 'Asia' }) as HTMLInputElement).checked).toBe(true);
    await kb.press(screen.getByRole('button', { name: 'Check' }));
    const live = screen.getByTestId('game-result');
    expect(live.getAttribute('aria-live')).toBe('polite');
    expect(live.textContent).toContain('Correct!');
    expect(live.textContent).toContain("It's Asia.");
    const cont = screen.getByRole('button', { name: 'Continue' });
    expect(document.activeElement).toBe(cont);
    await kb.press(cont);
    expect(onDone).toHaveBeenCalledWith({ 'maps-01-f1': true });
  });

  it('grades a wrong answer gently and shows the right one', async () => {
    const { onDone, kb } = setup();
    await kb.press(screen.getByRole('button', { name: 'Check' }));
    expect(screen.getByTestId('game-result').textContent).toContain('Choose an answer first.');
    await kb.press(screen.getByRole('radio', { name: 'Africa' }), ' ');
    await kb.press(screen.getByRole('button', { name: 'Check' }));
    const text = screen.getByTestId('game-result').textContent!;
    expect(text).toContain('Not quite.');
    expect(text).toContain('The answer is Asia.');
    expect(screen.getByText(/correct answer/)).toBeTruthy();
    await kb.press(screen.getByRole('button', { name: 'Continue' }));
    expect(onDone).toHaveBeenCalledWith({ 'maps-01-f1': false });
  });

  it('supports fill-in answers through a labelled text input', async () => {
    const fill = { ...fact, recall: { ...fact.recall, acceptable: ['Asian continent'] } };
    const { onDone, kb } = setup(buildRecallRound(fill, 1));
    await kb.type(screen.getByRole('textbox', { name: fact.recall.question }), '  asia ');
    await kb.press(screen.getByRole('button', { name: 'Check' }));
    expect(screen.getByTestId('game-result').textContent).toContain('Correct!');
    await kb.press(screen.getByRole('button', { name: 'Continue' }));
    expect(onDone).toHaveBeenCalledWith({ 'maps-01-f1': true });
  });
});
