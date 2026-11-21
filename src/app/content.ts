/** The loaded course and chapter packs, indexed for the screens and the engines. */
import { loadChapter, loadCourse, type ChapterPack, type CoursePack, type PackChapter } from '../content/loader';
import type { Fact, Image, Lesson } from '../content/schema';
import type { FactIndex, FactIndexEntry } from '../engine/session';

export interface AppContent {
  course: CoursePack;
  chapters: readonly ChapterPack[];
  lessons: ReadonlyMap<string, Lesson>;
  /** levelId -> its chapter in the course pack. */
  chapterOf: ReadonlyMap<string, PackChapter>;
  factIndex: FactIndex;
}

export function indexContent(course: CoursePack, chapters: readonly ChapterPack[]): AppContent {
  const lessons = new Map<string, Lesson>();
  const factIndex = new Map<string, FactIndexEntry>();
  for (const pack of chapters) {
    for (const lesson of pack.lessons) {
      lessons.set(lesson.id, lesson);
      for (const fact of lesson.facts) factIndex.set(fact.id, { fact, lessonId: lesson.id, interests: lesson.interests });
    }
  }
  const chapterOf = new Map<string, PackChapter>();
  for (const ch of course.chapters) for (const l of ch.levels) chapterOf.set(l.id, ch);
  return { course, chapters, lessons, chapterOf, factIndex };
}

export async function fetchContent(): Promise<AppContent> {
  const course = await loadCourse();
  const chapters = await Promise.all(course.chapters.map((c) => loadChapter(c.id)));
  return indexContent(course, chapters);
}

/** Unique cited articles of a lesson (or of some of its claims), in first-cited order. */
export function lessonSources(lesson: Lesson, claimIds?: readonly string[]): { article: string; oldid: number; url: string }[] {
  const wanted = claimIds ? new Set(claimIds) : null;
  const seen = new Map<string, { article: string; oldid: number; url: string }>();
  for (const c of lesson.claims) {
    if (wanted && !wanted.has(c.id)) continue;
    const key = `${c.citation.article}|${c.citation.oldid}`;
    if (!seen.has(key)) seen.set(key, { article: c.citation.article, oldid: c.citation.oldid, url: c.citation.url });
  }
  return [...seen.values()];
}

/** The artwork of the first learn block that shares a claim with the fact, if any. */
export function imageForFact(lesson: Lesson, fact: Fact): Image | undefined {
  const claims = new Set(fact.claimIds);
  return lesson.learn.find((b) => b.image && b.claimIds.some((id) => claims.has(id)))?.image;
}

/** Every artwork in the shipped lessons, in course order. */
export function allImages(content: AppContent): { lesson: Lesson; image: Image }[] {
  const out: { lesson: Lesson; image: Image }[] = [];
  for (const pack of content.chapters) for (const lesson of pack.lessons) for (const b of lesson.learn) if (b.image) out.push({ lesson, image: b.image });
  return out;
}
