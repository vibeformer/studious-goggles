/**
 * The lesson artworks used by the shipped chapters (those in public/packs/course.json), as
 * service-worker precache glob patterns. Runs at Vite config time, after `npm run content:build`.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ChapterPack, CoursePack } from '../src/content/loader.ts';

export function shippedImageFiles(packsDir: string): string[] {
  const coursePath = join(packsDir, 'course.json');
  if (!existsSync(coursePath)) return [];
  const course = JSON.parse(readFileSync(coursePath, 'utf8')) as CoursePack;
  const files = new Set<string>();
  for (const ch of course.chapters) {
    const packPath = join(packsDir, `${ch.id}.json`);
    if (!existsSync(packPath)) continue;
    const pack = JSON.parse(readFileSync(packPath, 'utf8')) as ChapterPack;
    for (const lesson of pack.lessons) for (const block of lesson.learn) if (block.image) files.add(block.image.file);
  }
  return [...files].sort();
}

/** Glob patterns (relative to dist/) for workbox injectManifest. */
export const imageGlobPatterns = (packsDir: string): string[] => shippedImageFiles(packsDir).map((f) => `art/commons/${f}`);
