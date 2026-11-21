// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/preact';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { brand } from '../../config/brand';
import { MOODS, hostSvgString } from './art';
import { Host } from './Host';
import { speak, speechSupported } from './speech';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Host', () => {
  it.each(MOODS)('renders the %s mood as a labelled image', (mood) => {
    render(<Host mood={mood} line="Step right up!" />);
    const img = screen.getByRole('img');
    expect(img.tagName.toLowerCase()).toBe('svg');
    expect(img.querySelector('title')?.textContent).toContain(brand.hostName);
    expect(screen.getByTestId('host').dataset.mood).toBe(mood);
    expect(screen.getByText('Step right up!')).toBeTruthy();
  });

  it('makes the speech bubble a live region only when asked', () => {
    const { container, rerender } = render(<Host line="Hello" />);
    expect(container.querySelector('.host__bubble')?.getAttribute('aria-live')).toBeNull();
    rerender(<Host line="Hello" live />);
    expect(container.querySelector('.host__bubble')?.getAttribute('aria-live')).toBe('polite');
  });

  it('public/art/host.svg is the same original art (run npm run icons:build after changing it)', () => {
    const file = readFileSync(join(process.cwd(), 'public/art/host.svg'), 'utf8');
    expect(file).toBe(hostSvgString('greet', `${brand.hostName}, ${brand.hostTitle}`));
    expect(file).not.toMatch(/<image|href=|<script|font-family/i);
  });
});

describe('speech', () => {
  it('is a no-op when unsupported or off', () => {
    expect(speechSupported()).toBe(false);
    expect(speak('Hello', true)).toBe(false);
  });

  it('reads aloud only when the voice setting is on', () => {
    const synth = { speak: vi.fn(), cancel: vi.fn() };
    vi.stubGlobal('speechSynthesis', synth);
    vi.stubGlobal(
      'SpeechSynthesisUtterance',
      class {
        rate = 1;
        pitch = 1;
        constructor(public text: string) {}
      },
    );
    expect(speak('Hello', false)).toBe(false);
    expect(synth.speak).not.toHaveBeenCalled();
    expect(speak('Hello', true)).toBe(true);
    expect(synth.speak).toHaveBeenCalledTimes(1);
    render(<Host line="Knock knock" voice />);
    expect(synth.speak).toHaveBeenCalledTimes(2);
  });
});
