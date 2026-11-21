/**
 * Text descriptions of map areas for screen readers and the list alternative, e.g.
 * "west part of the map, north of the equator, near 9°N 8°E". Never names the country.
 */
import type { BBox, ViewBox } from '../../engine/rounds';

const deg = (v: number, pos: string, neg: string) => `${Math.abs(Math.round(v))}°${v < 0 ? neg : pos}`;

/** Where the area's box centre sits in the current view, in thirds. */
export function partOfView(bbox: BBox, view: ViewBox): string {
  const [vx, vy, vw, vh] = view;
  const fx = ((bbox[0] + bbox[2]) / 2 - vx) / vw;
  const fy = ((bbox[1] + bbox[3]) / 2 - vy) / vh;
  const ns = fy < 1 / 3 ? 'north' : fy > 2 / 3 ? 'south' : '';
  const ew = fx < 1 / 3 ? 'west' : fx > 2 / 3 ? 'east' : '';
  if (!ns && !ew) return 'centre of the map';
  return `${ns && ew ? `${ns}-${ew}` : ns || ew} part of the map`;
}

export function hemisphere(lat: number): string {
  if (Math.abs(lat) < 2) return 'on the equator';
  return lat > 0 ? 'north of the equator' : 'south of the equator';
}

export function describeArea(feature: { centroid: readonly [number, number]; bbox: BBox }, view: ViewBox): string {
  const [lon, lat] = feature.centroid;
  return `${partOfView(feature.bbox, view)}, ${hemisphere(lat)}, near ${deg(lat, 'N', 'S')} ${deg(lon, 'E', 'W')}`;
}

export const areaLabel = (index: number, description: string): string => `Area ${index + 1}: ${description}`;
