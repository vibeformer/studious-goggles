import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ChapterPack, CoursePack } from '../../src/content/loader';
import { MAP_IDS, OLDID, SOURCE_TEXT, fixtureCourse, fixtureLesson, sourcesIndex } from '../../src/content/test-fixture';
import { buildPacks, ContentBuildError } from './build-packs';

let root: string;

function write(rel: string, data: unknown): void {
  const file = join(root, rel);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data));
}

/** Chapter "demo" is complete (1 level); chapter "later" has 1 of 2 lessons. */
function writeFixture(): void {
  const course = fixtureCourse();
  const later = { ...fixtureCourse([{ id: 'later-01', gameType: 'recall' }, { id: 'later-02', gameType: 'recall' }]).chapters[0], id: 'later', order: 2 };
  course.chapters.push(later);
  course.title = '{{courseName}}';
  write('content/course.json', course);
  write('content/lessons/demo/demo-01.json', fixtureLesson());
  const laterLesson = fixtureLesson('later-01');
  laterLesson.chapterId = 'later';
  write('content/lessons/later/later-01.json', laterLesson);
  write('content/sources/sources.json', sourcesIndex());
  write(`content/sources/enwiki/${OLDID}.txt`, SOURCE_TEXT);
  write('content/map-index.json', MAP_IDS.map((id) => ({ id, name: id, centroid: [0, 0] })));
}

describe('buildPacks', () => {
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'kk-packs-'));
    writeFixture();
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('writes only complete chapters, with a content version', () => {
    const out = join(root, 'public/packs');
    buildPacks(root, out);
    const course = JSON.parse(readFileSync(join(out, 'course.json'), 'utf8')) as CoursePack;
    expect(course.courseId).toBe('world-foundations');
    expect(course.title).toBe('World Foundations');
    expect(course.version).toMatch(/^[0-9a-f]{64}$/);
    expect(course.chapters.map((c) => c.id)).toEqual(['demo']);
    expect(course.chapters[0].levels).toEqual([{ id: 'demo-01', order: 1, title: 'Level 1', gameType: 'recall' }]);
    const demo = JSON.parse(readFileSync(join(out, 'demo.json'), 'utf8')) as ChapterPack;
    expect(demo.chapterId).toBe('demo');
    expect(demo.lessons.map((l) => l.id)).toEqual(['demo-01']);
    expect(existsSync(join(out, 'later.json'))).toBe(false);
  });

  it('changes the version when a lesson changes', () => {
    const out = join(root, 'public/packs');
    const first = buildPacks(root, out).course.version;
    const lesson = fixtureLesson();
    lesson.title = 'A renamed lesson';
    write('content/lessons/demo/demo-01.json', lesson);
    expect(buildPacks(root, out).course.version).not.toBe(first);
  });

  it('aborts on a fact-check error without writing packs', () => {
    const bad = fixtureLesson();
    bad.claims[0].citation.quote = 'This sentence is not in the cached source.';
    write('content/lessons/demo/demo-01.json', bad);
    const out = join(root, 'public/packs');
    expect(() => buildPacks(root, out)).toThrow(ContentBuildError);
    expect(existsSync(join(out, 'course.json'))).toBe(false);
  });

  it('aborts on a lesson that is not valid JSON', () => {
    write('content/lessons/demo/demo-01.json', '{ not json');
    expect(() => buildPacks(root, join(root, 'public/packs'))).toThrow(ContentBuildError);
  });
});
