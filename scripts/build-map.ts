/**
 * Generates the world map from public-domain Natural Earth data (world-atlas, 110m).
 * Outputs src/generated/world-map.json (SVG paths in an Equal Earth projection)
 * and content/map-index.json (ids, names, and centroids for the fact-check and authors).
 * Run with `npm run map:build`; both outputs are committed.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { geoCentroid, geoEqualEarth, geoPath } from 'd3-geo';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';

export const VIEW_BOX = '0 0 1000 520';
export const ATTRIBUTION = 'Made with Natural Earth (public domain), via world-atlas (ISC)';

export interface MapFeature {
  id: string;
  name: string;
  d: string;
  centroid: [number, number];
  bbox: [number, number, number, number];
}

export interface WorldMap {
  viewBox: string;
  attribution: string;
  features: MapFeature[];
}

export interface MapIndexEntry {
  id: string;
  name: string;
  centroid: [number, number];
}

type CountryProps = { name?: string };

const round = (n: number, digits: number): number => {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
};

export const slug = (s: string): string =>
  s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/** Projects every country of a world-atlas topology into the 1000x520 map. */
export function buildMap(topology: Topology): { map: WorldMap; index: MapIndexEntry[] } {
  const countries = topology.objects.countries as GeometryCollection<CountryProps>;
  const fc = feature(topology, countries) as FeatureCollection<Geometry, CountryProps>;
  const projection = geoEqualEarth().fitExtent(
    [
      [8, 8],
      [992, 512],
    ],
    fc,
  );
  const path = geoPath(projection).digits(1);

  const features: MapFeature[] = fc.features
    .map((f: Feature<Geometry, CountryProps>) => {
      const name = f.properties?.name ?? 'Unknown';
      const id = f.id !== undefined && f.id !== '' ? String(f.id) : `x-${slug(name)}`;
      const [[x0, y0], [x1, y1]] = path.bounds(f);
      const [lon, lat] = geoCentroid(f);
      return {
        id,
        name,
        d: path(f) ?? '',
        centroid: [round(lon, 2), round(lat, 2)] as [number, number],
        bbox: [round(x0, 1), round(y0, 1), round(x1, 1), round(y1, 1)] as [number, number, number, number],
      };
    })
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  return {
    map: { viewBox: VIEW_BOX, attribution: ATTRIBUTION, features },
    index: features.map(({ id, name, centroid }) => ({ id, name, centroid })),
  };
}

export function loadWorldAtlas(): Topology {
  const file = createRequire(import.meta.url).resolve('world-atlas/countries-110m.json');
  return JSON.parse(readFileSync(file, 'utf8')) as Topology;
}

function main(): void {
  const { map, index } = buildMap(loadWorldAtlas());
  const mapFile = fileURLToPath(new URL('../src/generated/world-map.json', import.meta.url));
  const indexFile = fileURLToPath(new URL('../content/map-index.json', import.meta.url));
  writeFileSync(mapFile, JSON.stringify(map) + '\n');
  writeFileSync(indexFile, JSON.stringify(index, null, 1) + '\n');
  console.log(`map:build wrote ${map.features.length} features to src/generated/world-map.json and content/map-index.json`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
