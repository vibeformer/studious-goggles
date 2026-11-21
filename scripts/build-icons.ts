/**
 * Writes public/art/host.svg and public/icons/icon.svg from the host art in src/ui/host/art.ts,
 * then renders the PNG icons with Playwright chromium. Run with `npm run icons:build`; commit the output.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { brand } from '../src/config/brand.ts';
import { hostSvgString } from '../src/ui/host/art.ts';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const ICONS = join(ROOT, 'public/icons');
const TITLE = `${brand.hostName}, ${brand.hostTitle}`;

/** The square icon: the host on the brand background with a gold rim. `scale` is the host's share of the side. */
function iconSvg(scale: number, rounded: boolean): string {
  const host = hostSvgString('greet', TITLE)
    .replace(/^<svg[^>]*>\n/, '')
    .replace(/<\/svg>\n$/, '')
    .replace(/ {2}<title[^>]*>.*<\/title>\n/, '');
  const size = 512;
  const w = size * scale;
  const h = w * (220 / 200);
  const x = (size - w) / 2;
  const y = (size - h) / 2 + size * 0.02;
  const r = rounded ? 96 : 0;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" role="img" aria-labelledby="t">`,
    `  <title id="t">${TITLE}</title>`,
    `  <rect width="${size}" height="${size}" rx="${r}" fill="${brand.themeColor}"/>`,
    `  <circle cx="256" cy="262" r="${size * scale * 0.62}" fill="#9fe3dc" fill-opacity="0.08"/>`,
    `  <svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="0 0 200 220">`,
    host,
    '  </svg>',
    '</svg>',
    '',
  ].join('\n');
}

async function main(): Promise<void> {
  mkdirSync(ICONS, { recursive: true });
  mkdirSync(join(ROOT, 'public/art'), { recursive: true });
  writeFileSync(join(ROOT, 'public/art/host.svg'), hostSvgString('greet', TITLE));
  writeFileSync(join(ICONS, 'icon.svg'), iconSvg(0.8, true));

  const targets: { file: string; size: number; svg: string }[] = [
    { file: 'icon-192.png', size: 192, svg: iconSvg(0.8, false) },
    { file: 'icon-512.png', size: 512, svg: iconSvg(0.8, false) },
    // Maskable icons are cropped to a circle of 80% of the side: keep the host inside it.
    { file: 'maskable-512.png', size: 512, svg: iconSvg(0.56, false) },
    { file: 'apple-touch-icon-180.png', size: 180, svg: iconSvg(0.78, false) },
  ];

  const browser = await chromium.launch({ channel: 'chromium' });
  try {
    for (const t of targets) {
      const page = await browser.newPage({ viewport: { width: t.size, height: t.size }, deviceScaleFactor: 1 });
      const svg = t.svg.replace('<svg ', `<svg width="${t.size}" height="${t.size}" `);
      await page.setContent(`<!doctype html><html><body style="margin:0;background:${brand.themeColor}">${svg}</body></html>`);
      await page.screenshot({ path: join(ICONS, t.file), clip: { x: 0, y: 0, width: t.size, height: t.size } });
      await page.close();
      console.log(`icons:build wrote public/icons/${t.file}`);
    }
  } finally {
    await browser.close();
  }
}

await main();
