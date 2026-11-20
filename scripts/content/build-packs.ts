/**
 * Builds the static content packs: public/packs/course.json (complete chapters only)
 * and public/packs/<chapterId>.json. Aborts when the fact-check reports any error.
 * Runs before every dev server and build (`npm run content:build`).
 */
import { createHash } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { completeChapterIds, validateCourse, type Issue } from '../../src/content/factcheck.ts';
import type { ChapterPack, CoursePack } from '../../src/content/loader.ts';
import { brand } from '../../src/config/brand.ts';
import { CourseSchema, LessonSchema } from '../../src/content/schema.ts';
import { formatIssues } from './factcheck.ts';
import { loadContent } from './load.ts';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

export class ContentBuildError extends Error {
  constructor(readonly errors: Issue[]) {
    super(`content:build aborted: the fact-check found ${errors.length} error(s); run npm run factcheck`);
  }
}

export function buildPacks(root: string, outDir: string): { course: CoursePack; chapters: ChapterPack[] } {
  const { input, loadIssues } = loadContent(root);
  const errors = [...loadIssues, ...validateCourse(input)].filter((i) => i.level === 'error');
  if (errors.length > 0) throw new ContentBuildError(errors);

  const course = CourseSchema.parse(input.course);
  const lessonFiles = [...input.lessons].sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
  const lessons = lessonFiles.map((l) => LessonSchema.parse(l.data));
  const complete = completeChapterIds(course, lessons);

  const hash = createHash('sha256').update(JSON.stringify(input.course));
  for (const l of lessonFiles) hash.update(`\0${l.file}\0${JSON.stringify(l.data)}`);

  const chapters = course.chapters.filter((ch) => complete.has(ch.id)).sort((a, b) => a.order - b.order);
  const coursePack: CoursePack = {
    schemaVersion: 1,
    courseId: course.id,
    // course.json writes the name as a token so brand.ts stays its single source.
    title: course.title.replaceAll('{{courseName}}', brand.courseName),
    version: hash.digest('hex'),
    chapters: chapters.map((ch) => ({
      id: ch.id,
      order: ch.order,
      title: ch.title,
      spineTitle: ch.spineTitle,
      interests: ch.interests,
      stretch: ch.stretch,
      levels: [...ch.levels].sort((a, b) => a.order - b.order).map(({ id, order, title, gameType }) => ({ id, order, title, gameType })),
    })),
  };
  const chapterPacks: ChapterPack[] = chapters.map((ch) => ({
    chapterId: ch.id,
    lessons: lessons.filter((l) => l.chapterId === ch.id).sort((a, b) => a.order - b.order),
  }));

  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'course.json'), JSON.stringify(coursePack));
  for (const p of chapterPacks) writeFileSync(join(outDir, `${p.chapterId}.json`), JSON.stringify(p));
  return { course: coursePack, chapters: chapterPacks };
}

function main(): void {
  try {
    const { course, chapters } = buildPacks(ROOT, join(ROOT, 'public/packs'));
    const lessonCount = chapters.reduce((n, c) => n + c.lessons.length, 0);
    console.log(`content:build wrote ${chapters.length} chapter pack(s), ${lessonCount} lessons, version ${course.version.slice(0, 12)}`);
  } catch (e) {
    if (e instanceof ContentBuildError) {
      console.error(formatIssues(e.errors));
      console.error(e.message);
      process.exit(1);
    }
    throw e;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
