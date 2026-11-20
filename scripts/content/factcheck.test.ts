import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runFactcheck } from './factcheck';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

describe('factcheck CLI', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('passes on the committed content with the network disabled', () => {
    const fetchSpy = vi.fn(() => {
      throw new Error('network disabled in this test');
    });
    vi.stubGlobal('fetch', fetchSpy);
    const result = runFactcheck(ROOT);
    expect(result.shown.filter((i) => i.level === 'error')).toEqual([]);
    expect(result.issues.filter((i) => i.code === 'chapter-incomplete' && i.message.includes('"maps"'))).toEqual([]);
    expect(result.lessons).toBeGreaterThanOrEqual(5);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('limits the output to the given files', () => {
    const result = runFactcheck(ROOT, ['content/lessons/maps/maps-01.json']);
    expect(result.shown.every((i) => i.file === 'content/lessons/maps/maps-01.json' || i.level === 'error')).toBe(true);
    expect(result.warnings).toBe(0);
  });
});
