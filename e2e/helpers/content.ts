/** The answer key for E2E: the lesson JSON in content/lessons, read straight from disk. */
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Fact, Lesson } from '../../src/content/schema';

const LESSONS = fileURLToPath(new URL('../../content/lessons/', import.meta.url));

function readChapter(chapterId: string): Lesson[] {
  return readdirSync(LESSONS + chapterId)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(readFileSync(`${LESSONS}${chapterId}/${f}`, 'utf8')) as Lesson);
}

/** Every lesson of the chapters the specs play (maps, plus films for My list). */
export const lessons: Lesson[] = [...readChapter('maps'), ...readChapter('films')];

export const lesson = (id: string): Lesson => {
  const l = lessons.find((x) => x.id === id);
  if (!l) throw new Error(`No lesson ${id}`);
  return l;
};

export const facts: Fact[] = lessons.flatMap((l) => l.facts);
export const factById = new Map(facts.map((f) => [f.id, f]));
