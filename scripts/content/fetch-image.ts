/**
 * Self-hosts one public-domain or CC0 artwork from Wikimedia Commons.
 *
 *   npm run content:image -- "File:Mona Lisa, by Leonardo da Vinci, from C2RMF retouched.jpg"
 *
 * Refuses any license outside the allowlist, downloads a JPEG/WebP thumbnail with a long edge
 * of at most 1200 px and at most 200 KB, writes it to public/art/commons/<slug>.<ext>, and records
 * the metadata in content/sources/commons.json so the fact-check can verify it offline.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isAllowedImageLicense, type CommonsEntry, type CommonsIndex } from '../../src/content/factcheck.ts';
import { commonsFileUrl } from '../../src/content/schema.ts';
import { htmlToText, WikiClient } from './wiki.ts';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const COMMONS_API = 'https://commons.wikimedia.org/w/api.php';
export const MAX_EDGE = 1200;
export const MAX_BYTES = 200 * 1024;
/** Standard Wikimedia thumbnail widths, largest first. */
const WIDTH_STEPS = [1280, 960, 500, 330, 250];
const MIME_EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/webp': 'webp' };

interface ImageInfo {
  url: string;
  width: number;
  height: number;
  mime: string;
  thumburl?: string;
  thumbwidth?: number;
  thumbheight?: number;
  extmetadata?: Record<string, { value?: unknown }>;
}

const meta = (info: ImageInfo, key: string): string => {
  const v = info.extmetadata?.[key]?.value;
  return typeof v === 'string' ? htmlToText(v).replace(/\n/g, ' ').trim() : '';
};

export const fileSlug = (fileTitle: string): string =>
  fileTitle
    .replace(/^File:/, '')
    .replace(/\.[a-z0-9]+$/i, '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');

/** Thumbnail widths whose long edge fits MAX_EDGE, largest first, never upscaling. */
export function candidateWidths(width: number, height: number): number[] {
  const fits = (w: number) => Math.max(w, Math.round((w * height) / width)) <= MAX_EDGE;
  const steps = WIDTH_STEPS.filter((w) => w < width && fits(w));
  if (fits(width)) steps.unshift(width);
  return steps;
}

async function imageInfo(client: WikiClient, fileTitle: string, extra: Record<string, string> = {}): Promise<{ title: string; info: ImageInfo }> {
  const data = (await client.get({
    action: 'query',
    titles: fileTitle,
    prop: 'imageinfo',
    iiprop: 'url|size|mime|extmetadata',
    iiextmetadatafilter: 'ObjectName|Artist|DateTimeOriginal|LicenseShortName',
    ...extra,
  })) as { query?: { pages?: Array<{ title: string; missing?: boolean; imageinfo?: ImageInfo[] }> } };
  const page = data.query?.pages?.[0];
  const info = page?.imageinfo?.[0];
  if (!page || page.missing || !info) throw new Error(`Commons file not found: ${fileTitle}`);
  return { title: page.title, info };
}

/** Fetches metadata and a fitting thumbnail. Pure apart from the client's network calls. */
export async function fetchCommonsImage(
  client: WikiClient,
  fileTitle: string,
  now: () => Date = () => new Date(),
): Promise<{ fileName: string; entry: CommonsEntry; bytes: Uint8Array }> {
  const { title, info } = await imageInfo(client, fileTitle);
  const license = meta(info, 'LicenseShortName');
  if (!isAllowedImageLicense(license)) {
    throw new Error(`Refusing ${title}: license "${license || 'unknown'}" is not public domain or CC0`);
  }
  const widths = candidateWidths(info.width, info.height);
  if (widths.length === 0) throw new Error(`No thumbnail size fits ${MAX_EDGE} px for ${title}`);
  for (const w of widths) {
    const { info: sized } = await imageInfo(client, title, { iiurlwidth: String(w) });
    const { bytes, contentType } = await client.download(sized.thumburl ?? sized.url);
    const mime = contentType.split(';')[0].trim();
    const ext = MIME_EXT[mime];
    if (!ext) throw new Error(`Refusing ${title}: the thumbnail is ${mime || 'unknown'}, not JPEG or WebP; pick a JPEG file`);
    if (bytes.byteLength > MAX_BYTES) continue;
    const width = sized.thumbwidth ?? info.width;
    const height = sized.thumbheight ?? info.height;
    if (Math.max(width, height) > MAX_EDGE) continue;
    const entry: CommonsEntry = {
      commonsTitle: title,
      commonsUrl: commonsFileUrl(title),
      title: meta(info, 'ObjectName') || title.replace(/^File:/, '').replace(/\.[a-z0-9]+$/i, ''),
      artist: meta(info, 'Artist'),
      date: meta(info, 'DateTimeOriginal'),
      license,
      width,
      height,
      bytes: bytes.byteLength,
      mime,
      fetchedAt: now().toISOString(),
    };
    return { fileName: `${fileSlug(title)}.${ext}`, entry, bytes };
  }
  throw new Error(`No thumbnail of ${title} is under ${MAX_BYTES / 1024} KB`);
}

async function main(): Promise<void> {
  const titles = process.argv.slice(2);
  if (titles.length === 0) {
    console.error('Usage: npm run content:image -- "File:Name.jpg" ...');
    process.exit(2);
  }
  const indexFile = join(ROOT, 'content/sources/commons.json');
  const artDir = join(ROOT, 'public/art/commons');
  mkdirSync(artDir, { recursive: true });
  mkdirSync(join(ROOT, 'content/sources'), { recursive: true });
  const index: CommonsIndex = existsSync(indexFile) ? (JSON.parse(readFileSync(indexFile, 'utf8')) as CommonsIndex) : {};
  const client = new WikiClient({ api: COMMONS_API, contact: process.env.WIKI_UA_CONTACT });
  for (const raw of titles) {
    const fileTitle = raw.startsWith('File:') ? raw : `File:${raw}`;
    const { fileName, entry, bytes } = await fetchCommonsImage(client, fileTitle);
    writeFileSync(join(artDir, fileName), bytes);
    index[fileName] = entry;
    const sorted = Object.fromEntries(Object.entries(index).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
    writeFileSync(indexFile, JSON.stringify(sorted, null, 2) + '\n');
    console.log(`saved public/art/commons/${fileName} (${entry.width}x${entry.height}, ${Math.round(entry.bytes / 1024)} KB, ${entry.license})`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
