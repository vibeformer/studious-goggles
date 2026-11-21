/**
 * Test-only helpers: the real course and lessons straight from content/ (no build step needed),
 * a fixture course with an artwork, and a controllable clock.
 */
import courseJson from '../../content/course.json';
import type { ChapterPack, CoursePack } from '../content/loader';
import type { Course, Image, Lesson } from '../content/schema';
import { fixtureLesson } from '../content/test-fixture';
import type { Clock } from '../lib/clock';
import { indexContent, type AppContent } from './content';

const lessonFiles = import.meta.glob<Lesson>('../../content/lessons/*/*.json', { eager: true, import: 'default' });

/** The shipped chapters (every level authored), shaped like the built packs. */
export function realContent(): AppContent {
  const course = courseJson as unknown as Course;
  const lessons = Object.values(lessonFiles);
  const ids = new Set(lessons.map((l) => l.id));
  const shipped = course.chapters.filter((ch) => ch.levels.length > 0 && ch.levels.every((l) => ids.has(l.id))).sort((a, b) => a.order - b.order);
  const pack: CoursePack = {
    schemaVersion: 1,
    courseId: course.id,
    title: 'Test course',
    version: 'test',
    chapters: shipped.map((ch) => ({
      id: ch.id,
      order: ch.order,
      title: ch.title,
      spineTitle: ch.spineTitle,
      interests: ch.interests,
      stretch: ch.stretch,
      levels: [...ch.levels].sort((a, b) => a.order - b.order).map(({ id, order, title, gameType }) => ({ id, order, title, gameType })),
    })),
  };
  const chapters: ChapterPack[] = shipped.map((ch) => ({
    chapterId: ch.id,
    lessons: lessons.filter((l) => l.chapterId === ch.id).sort((a, b) => a.order - b.order),
  }));
  return indexContent(pack, chapters);
}

export const TEST_IMAGE: Image = {
  file: 'water-lilies.jpg',
  alt: 'A pond of water lilies painted in soft blues and greens',
  credit: {
    title: 'Water Lilies',
    artist: 'A painter',
    date: '1906',
    license: 'PD-Art',
    commonsUrl: 'https://commons.wikimedia.org/wiki/File:Water_Lilies.jpg',
  },
};

/** One chapter with one fixture lesson whose first learn block has an artwork and a recommendation. */
export function imageContent(): AppContent {
  const lesson = fixtureLesson('demo-01', 1);
  lesson.learn = [{ ...lesson.learn[0], image: TEST_IMAGE }];
  lesson.recommend = { kind: 'painting', title: 'Water Lilies', prompt: 'What colour is the water?', claimIds: ['demo-01-c1'] };
  const course: CoursePack = {
    schemaVersion: 1,
    courseId: 'world-foundations',
    title: 'Test course',
    version: 'test',
    chapters: [{ id: 'demo', order: 1, title: 'Demo chapter', spineTitle: 'Demo', interests: ['geography'], stretch: false, levels: [{ id: 'demo-01', order: 1, title: lesson.title, gameType: 'recall' }] }],
  };
  return indexContent(course, [{ chapterId: 'demo', lessons: [lesson] }]);
}

export const DAY_MS = 86_400_000;

/** A clock tests can move: starts at 2026-03-10 10:00 in London. */
export function testClock(start = Date.UTC(2026, 2, 10, 10, 0), tz = 'Europe/London'): Clock & { advance(ms: number): void; set(ms: number): void } {
  let t = start;
  return {
    now: () => t,
    timeZone: () => tz,
    advance: (ms) => (t += ms),
    set: (ms) => (t = ms),
  };
}
