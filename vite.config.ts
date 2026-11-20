import preact from '@preact/preset-vite';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, type Plugin } from 'vite';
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

/** Replaces {{brand}} tokens in every HTML page and, in builds only, adds the CSP and referrer meta tags. */
function brandHtml(pushApiUrl: string | undefined): Plugin {
  const tokens: Record<string, string> = {
    productName: brand.productName,
    hostName: brand.hostName,
    tagline: brand.tagline,
    courseName: brand.courseName,
  };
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
        key in tokens ? escapeHtml(tokens[key]) : match,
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

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  return {
    base: process.env.BASE_PATH ?? '/',
    plugins: [preact(), brandHtml(env.VITE_PUSH_API_URL)],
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
