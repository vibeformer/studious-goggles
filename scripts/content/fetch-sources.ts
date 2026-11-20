/**
 * Pins Wikipedia revisions into the committed offline cache.
 *
 *   npm run content:fetch -- "Title A" "Title B"   # resolve redirects, pin the current revision
 *   npm run content:fetch -- --oldid 123456         # pin one specific revision
 *   npm run content:fetch -- --refresh "Title A"    # re-pin a title that is already pinned
 *
 * Writes content/sources/enwiki/<oldid>.txt and upserts content/sources/sources.json.
 * Set WIKI_UA_CONTACT to add a contact to the User-Agent.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { SourcesIndex } from '../../src/content/factcheck.ts';
import { citationUrl } from '../../src/content/schema.ts';
import { WikiClient } from './wiki.ts';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SOURCES_DIR = join(ROOT, 'content/sources');
const SOURCES_FILE = join(SOURCES_DIR, 'sources.json');
const TEXT_DIR = join(SOURCES_DIR, 'enwiki');

/** Wikipedia titles ignore underscores and the case of the first letter. */
const titleKey = (t: string): string => {
  const s = t.replaceAll('_', ' ').trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export function parseArgs(argv: readonly string[]): { titles: string[]; oldids: number[]; refresh: boolean } {
  const titles: string[] = [];
  const oldids: number[] = [];
  let refresh = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--refresh') refresh = true;
    else if (a === '--oldid') {
      const n = Number(argv[++i]);
      if (!Number.isInteger(n) || n <= 0) throw new Error(`--oldid needs a positive integer, got ${argv[i]}`);
      oldids.push(n);
    } else titles.push(a);
  }
  return { titles, oldids, refresh };
}

function readSources(): SourcesIndex {
  return existsSync(SOURCES_FILE) ? (JSON.parse(readFileSync(SOURCES_FILE, 'utf8')) as SourcesIndex) : {};
}

function writeSources(sources: SourcesIndex): void {
  const sorted = Object.fromEntries(Object.entries(sources).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  writeFileSync(SOURCES_FILE, JSON.stringify(sorted, null, 2) + '\n');
}

async function main(): Promise<void> {
  const { titles, oldids, refresh } = parseArgs(process.argv.slice(2));
  if (titles.length === 0 && oldids.length === 0) {
    console.error('Usage: npm run content:fetch -- [--refresh] "Title" ... [--oldid N]');
    process.exit(2);
  }
  mkdirSync(TEXT_DIR, { recursive: true });
  const sources = readSources();
  const client = new WikiClient({ contact: process.env.WIKI_UA_CONTACT });
  const pinned = (t: string) => Object.keys(sources).find((k) => titleKey(k) === titleKey(t));

  const pin = async (oldid: number): Promise<void> => {
    const rev = await client.fetchRevisionText(oldid);
    writeFileSync(join(TEXT_DIR, `${rev.revid}.txt`), rev.text + '\n');
    const previous = sources[rev.title]?.oldid;
    sources[rev.title] = {
      oldid: rev.revid,
      url: citationUrl(rev.title, rev.revid),
      fetchedAt: new Date().toISOString(),
      chars: rev.text.length,
      license: 'CC BY-SA 4.0',
    };
    writeSources(sources);
    const note = previous && previous !== rev.revid ? ` (replaces ${previous})` : '';
    console.log(`pinned "${rev.title}" at oldid ${rev.revid}, ${rev.text.length} chars${note}`);
  };

  for (const title of titles) {
    const existing = pinned(title);
    if (existing && !refresh) {
      console.log(`skip "${title}": already pinned at oldid ${sources[existing].oldid}`);
      continue;
    }
    const rev = await client.resolve(title);
    if (sources[rev.title] && !refresh) {
      console.log(`skip "${title}": resolves to "${rev.title}", already pinned at oldid ${sources[rev.title].oldid}`);
      continue;
    }
    if (rev.title !== titleKey(title)) console.log(`"${title}" resolves to "${rev.title}"`);
    await pin(rev.revid);
  }
  for (const oldid of oldids) await pin(oldid);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
