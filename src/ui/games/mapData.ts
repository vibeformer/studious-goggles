/** The world map (src/generated/world-map.json), loaded as its own lazy chunk. */
import type { BBox } from '../../engine/rounds';

export interface MapFeature {
  id: string;
  name: string;
  d: string;
  /** [longitude, latitude] in degrees. */
  centroid: [number, number];
  /** [x0, y0, x1, y1] in map coordinates. */
  bbox: BBox;
}

export interface WorldMap {
  viewBox: string;
  attribution: string;
  features: MapFeature[];
}

let cache: Promise<WorldMap> | null = null;

export function loadWorldMap(): Promise<WorldMap> {
  cache ??= import('../../generated/world-map.json').then((m) => m.default as unknown as WorldMap).catch((e: unknown) => {
    cache = null;
    throw e;
  });
  return cache;
}
