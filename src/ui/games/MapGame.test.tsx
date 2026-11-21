// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { realContent } from '../../app/test-content';
import { buildMapRound } from '../../engine/rounds';
import { MapGame } from './MapGame';
import { describeArea, hemisphere, partOfView } from './mapDescribe';
import { keyboard } from './test-utils';

const lesson = realContent().lessons.get('maps-02')!;
const fact = lesson.facts.find((f) => f.id === 'maps-02-f1')!;
const round = buildMapRound(fact, 11);

afterEach(cleanup);

describe('mapDescribe', () => {
  it('describes an area by its place in the view and its coordinates, never its name', () => {
    expect(describeArea({ centroid: [8.1, 9.4], bbox: [0, 0, 10, 10] }, [0, 0, 100, 100])).toBe('north-west part of the map, north of the equator, near 9°N 8°E');
    expect(partOfView([45, 45, 55, 55], [0, 0, 100, 100])).toBe('centre of the map');
    expect(partOfView([80, 40, 90, 60], [0, 0, 100, 100])).toBe('east part of the map');
    expect(hemisphere(-0.5)).toBe('on the equator');
    expect(hemisphere(-20)).toBe('south of the equator');
  });
});

describe('MapGame', () => {
  it('is completed through the list alternative with the keyboard', async () => {
    const onDone = vi.fn();
    render(<MapGame round={round} onDone={onDone} />);
    expect(document.querySelector('[data-game-type="map"]')).toBeTruthy();
    await screen.findByTestId('world-map');
    const kb = keyboard();
    const toggle = screen.getByRole('button', { name: 'Use a list instead' });
    await kb.press(toggle);
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByTestId('world-map')).toBeNull();

    const radios = screen.getAllByRole('radio') as HTMLInputElement[];
    expect(radios.map((r) => r.dataset.featureId).sort()).toEqual([...round.candidates].sort());
    for (const r of radios) expect(r.labels?.[0]?.textContent).toMatch(/^Area \d: .+ part of the map|^Area \d: centre of the map/);
    const target = radios.find((r) => r.dataset.featureId === round.target)!;
    await kb.press(target, ' ');
    expect(target.checked).toBe(true);
    await kb.press(screen.getByRole('button', { name: 'Check' }));
    const live = screen.getByTestId('game-result');
    expect(live.textContent).toContain('Correct!');
    expect(live.textContent).toMatch(/That's area \d: Indonesia\./);
    await kb.press(screen.getByRole('button', { name: 'Continue' }));
    expect(onDone).toHaveBeenCalledWith({ 'maps-02-f1': true });
  });

  it('offers the map as a roving-focus radio group and grades a wrong area', async () => {
    const onDone = vi.fn();
    render(<MapGame round={round} onDone={onDone} />);
    await screen.findByTestId('world-map');
    const group = screen.getByRole('radiogroup', { name: fact.map!.prompt });
    const areas = screen.getAllByRole('radio');
    expect(areas).toHaveLength(round.candidates.length);
    expect(areas.map((a) => a.getAttribute('tabindex'))).toEqual(['0', ...areas.slice(1).map(() => '-1')]);
    for (const a of areas) expect(a.getAttribute('aria-label')).toMatch(/^Area \d: /);
    expect(group.closest('svg')!.querySelector('.map-land')!.getAttribute('aria-hidden')).toBe('true');

    const kb = keyboard();
    const wrongIndex = areas.findIndex((a) => a.dataset.featureId !== round.target);
    await kb.press(areas[0], ' ');
    for (let i = 0; i < wrongIndex; i++) await kb.user.keyboard('{ArrowRight}');
    const chosen = screen.getAllByRole('radio')[wrongIndex];
    expect(chosen.getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(chosen);
    expect(chosen.getAttribute('tabindex')).toBe('0');

    await kb.press(screen.getByRole('button', { name: 'Check' }));
    const live = screen.getByTestId('game-result');
    expect(live.textContent).toContain('Not quite.');
    expect(live.textContent).toMatch(/The answer is area \d: Indonesia\./);
    await kb.press(screen.getByRole('button', { name: 'Continue' }));
    expect(onDone).toHaveBeenCalledWith({ 'maps-02-f1': false });
  });
});
