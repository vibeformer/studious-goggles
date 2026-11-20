/**
 * IP and tone guard (plan D9). IP_TERMS apply to everything users or judges can see;
 * TONE_TERMS apply to the pages, the brand config, and the host lines.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { IP_TERMS, TONE_TERMS } from '../src/content/guard-terms';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TEXT_EXT = /\.(ts|tsx|js|mjs|json|html|css|svg|md|txt|webmanifest|xml)$/i;
const EXCLUDED = new Set(['src/content/guard-terms.ts', 'tests/guards.test.ts']);

const rel = (abs: string) => relative(ROOT, abs).split(sep).join('/');

function walk(dir: string, skip: (relPath: string) => boolean = () => false): string[] {
  const abs = join(ROOT, dir);
  if (!existsSync(abs)) return [];
  if (statSync(abs).isFile()) return [dir];
  const out: string[] = [];
  for (const name of readdirSync(abs)) {
    const child = rel(join(abs, name));
    if (skip(child)) continue;
    if (statSync(join(ROOT, child)).isDirectory()) out.push(...walk(child, skip));
    else if (TEXT_EXT.test(name)) out.push(child);
  }
  return out;
}

const keep = (files: string[]) => files.filter((f) => !EXCLUDED.has(f) && !f.startsWith('.kiro/'));

export const IP_SCOPE = keep([
  'index.html',
  'pricing.html',
  'app/index.html',
  ...walk('src'),
  ...walk('public', (p) => p === 'public/packs' || p.startsWith('public/packs/')),
  'content/course.json',
  ...walk('content/lessons'),
  'README.md',
  'CONTENT-LICENSE.md',
]).filter((f) => existsSync(join(ROOT, f)));

export const TONE_SCOPE = keep(['index.html', 'pricing.html', 'app/index.html', 'src/config/brand.ts', 'src/host/lines.ts']).filter((f) =>
  existsSync(join(ROOT, f)),
);

function hits(files: string[], patterns: readonly RegExp[]): string[] {
  const found: string[] = [];
  for (const f of files) {
    const lines = readFileSync(join(ROOT, f), 'utf8').split('\n');
    lines.forEach((line, i) => {
      for (const re of patterns) {
        const m = re.exec(line);
        if (m) found.push(`${f}:${i + 1}: "${m[0]}"`);
      }
    });
  }
  return found;
}

describe('IP and tone guard', () => {
  it('scans the pages, src, and brand files', () => {
    expect(IP_SCOPE).toContain('src/host/lines.ts');
    expect(IP_SCOPE).toContain('index.html');
    expect(IP_SCOPE).not.toContain('src/content/guard-terms.ts');
    expect(TONE_SCOPE).toEqual(expect.arrayContaining(['src/config/brand.ts', 'src/host/lines.ts', 'index.html']));
  });

  it('finds no third-party marks', () => {
    expect(hits(IP_SCOPE, IP_TERMS)).toEqual([]);
  });

  it('finds no shaming words or promises of intelligence', () => {
    expect(hits(TONE_SCOPE, [TONE_TERMS])).toEqual([]);
  });
});
