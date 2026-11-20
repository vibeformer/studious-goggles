import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildMap, loadWorldAtlas, type MapIndexEntry, type WorldMap } from './build-map';

describe('build-map', () => {
  const { map, index } = buildMap(loadWorldAtlas());

  it('projects at least 170 countries with unique ids and non-empty paths', () => {
    expect(map.viewBox).toBe('0 0 1000 520');
    expect(map.features.length).toBeGreaterThanOrEqual(170);
    const ids = map.features.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual([...ids].sort());
    for (const f of map.features) {
      expect(f.d.length).toBeGreaterThan(0);
      expect(f.bbox[0]).toBeLessThanOrEqual(f.bbox[2]);
      expect(f.bbox[1]).toBeLessThanOrEqual(f.bbox[3]);
    }
    expect(map.features.find((f) => f.id === '404')?.name).toBe('Kenya');
    expect(ids.filter((id) => id.startsWith('x-')).length).toBeGreaterThan(0);
  });

  it('matches the committed outputs', () => {
    const committed = JSON.parse(readFileSync(new URL('../src/generated/world-map.json', import.meta.url), 'utf8')) as WorldMap;
    const committedIndex = JSON.parse(readFileSync(new URL('../content/map-index.json', import.meta.url), 'utf8')) as MapIndexEntry[];
    expect(committed).toEqual(map);
    expect(committedIndex).toEqual(index);
  });
});
