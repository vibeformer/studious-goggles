import preact from '@preact/preset-vite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { imageGlobPatterns } from './scripts/precache-images.ts';
import { brand } from './src/config/brand.ts';

const escapeHtml = (s: string): string =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

function originOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

/** The landing page's shelf: one list item per shipped (non-stretch) volume in content/course.json. */
function shelfHtml(): string {
  const course = JSON.parse(readFileSync(new URL('./content/course.json', import.meta.url), 'utf8')) as {
    chapters: { order: number; title: string; spineTitle: string; stretch: boolean; levels: unknown[] }[];
  };
  return course.chapters
    .filter((c) => !c.stretch)
    .map(
      (c) =>
        `<li class="spine"><span class="spine__num">Vol. ${c.order}</span> <span class="spine__title">${escapeHtml(c.title)}</span> <span class="spine__levels">${c.levels.length} levels</span></li>`,
    )
    .join('\n          ');
}

/** Replaces {{brand}} tokens in every HTML page and, in builds only, adds the CSP and referrer meta tags. */
function brandHtml(pushApiUrl: string | undefined): Plugin {
  const tokens: Record<string, string> = {
    productName: brand.productName,
    hostName: brand.hostName,
    hostTitle: brand.hostTitle,
    tagline: brand.tagline,
    courseName: brand.courseName,
    themeColor: brand.themeColor,
  };
  const raw: Record<string, () => string> = { shelf: shelfHtml };
  const pushOrigin = originOf(pushApiUrl);
  const csp = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self'${pushOrigin ? ` ${pushOrigin}` : ''}`,
    "manifest-src 'self'",
    "worker-src 'self'",
    "base-uri 'self'",
    "form-action 'none'",
  ].join('; ');
  return {
    name: 'brand-html',
    transformIndexHtml(html, ctx) {
      const out = html.replace(/\{\{(\w+)\}\}/g, (match, key: string) =>
        key in tokens ? escapeHtml(tokens[key]) : key in raw ? raw[key]() : match,
      );
      if (ctx.server) return out;
      // Right after <meta charset>, so the policy governs every later tag.
      const meta =
        `\n    <meta http-equiv="Content-Security-Policy" content="${escapeHtml(csp)}" />` +
        `\n    <meta name="referrer" content="no-referrer" />`;
      const charset = /<meta charset="utf-8"\s*\/?>/i;
      if (!charset.test(out)) throw new Error(`brand-html: ${ctx.path} needs <meta charset="utf-8">`);
      return out.replace(charset, (m) => m + meta);
    },
  };
}

/** The installable app: the manifest comes from brand.ts; the SW is src/sw.ts (precache + knocks). */
function pwa(): Plugin[] {
  return VitePWA({
    strategies: 'injectManifest',
    srcDir: 'src',
    filename: 'sw.ts',
    injectRegister: false,
    // The icons are already precached by the glob below; listing them twice adds duplicate entries.
    includeManifestIcons: false,
    manifest: {
      name: brand.productName,
      short_name: brand.shortName,
      description: brand.tagline,
      start_url: 'app/',
      scope: './',
      display: 'standalone',
      background_color: brand.themeColor,
      theme_color: brand.themeColor,
      icons: [
        { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
        { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        { src: 'icons/icon.svg', sizes: 'any', type: 'image/svg+xml' },
      ],
    },
    injectManifest: {
      // The app shell, the content packs, the lazy map chunk, the icons, and the artworks of shipped chapters.
      globPatterns: ['**/*.{js,css,html,svg,png,json,webmanifest}', ...imageGlobPatterns(fileURLToPath(new URL('./public/packs', import.meta.url)))],
      maximumFileSizeToCacheInBytes: 5_000_000,
    },
  });
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  return {
    base: process.env.BASE_PATH ?? '/',
    plugins: [preact(), brandHtml(env.VITE_PUSH_API_URL), pwa()],
    build: {
      rollupOptions: {
        input: {
          main: fileURLToPath(new URL('./index.html', import.meta.url)),
          pricing: fileURLToPath(new URL('./pricing.html', import.meta.url)),
          app: fileURLToPath(new URL('./app/index.html', import.meta.url)),
        },
      },
    },
  };
});
