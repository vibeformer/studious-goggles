/** A small valid course, lesson, and source cache for fact-check and pack tests (test-only helper). */
import type { CourseInput, SourcesIndex } from './factcheck';
import { citationUrl, type Course, type GameType, type Lesson } from './schema';

export const ARTICLE = 'Test article';
export const OLDID = 1001;
export const SOURCE_TEXT = [
  'Alpha Centauri is the closest star system to the Sun.',
  'The Pacific is the largest and deepest of the oceans.',
  'Mount Everest is the highest mountain above sea level.',
  'The painting "Water Lilies" is a series of about 250 oil paintings.',
].join('\n');
export const MAP_IDS = ['001', '002', '003', '004'];

export const sourcesIndex = (): SourcesIndex => ({
  [ARTICLE]: { oldid: OLDID, url: citationUrl(ARTICLE, OLDID), fetchedAt: '2026-11-20T00:00:00.000Z', chars: SOURCE_TEXT.length, license: 'CC BY-SA 4.0' },
});

export function fixtureCourse(levels: ReadonlyArray<{ id: string; gameType: GameType }> = [{ id: 'demo-01', gameType: 'recall' }]): Course {
  return {
    schemaVersion: 1,
    id: 'world-foundations',
    title: 'Test course',
    chapters: [
      {
        id: 'demo',
        order: 1,
        title: 'Demo chapter',
        spineTitle: 'Demo',
        interests: ['geography'],
        stretch: false,
        levels: levels.map((l, i) => ({ id: l.id, order: i + 1, title: `Level ${i + 1}`, gameType: l.gameType, suggestedArticles: [ARTICLE] })),
      },
    ],
  };
}

const claim = (id: string, quote: string) => ({
  id,
  text: 'A claim in plain words.',
  citation: { article: ARTICLE, oldid: OLDID, url: citationUrl(ARTICLE, OLDID), quote },
});

/** A valid recall lesson whose 4 facts also have timeline, connection, and (the first) map. */
export function fixtureLesson(id = 'demo-01', order = 1): Lesson {
  const p = id;
  return {
    schemaVersion: 1,
    id,
    chapterId: 'demo',
    order,
    title: 'A demo lesson',
    reviewed: false,
    interests: ['geography'],
    host: { intro: 'Step right up!', outro: 'No obligation.' },
    learn: [{ text: 'Some learning text.', claimIds: [`${p}-c1`, `${p}-c2`] }],
    whyItMatters: { text: 'Why it matters.', claimIds: [`${p}-c2`] },
    useIt: { text: 'Say this at dinner.', claimIds: [`${p}-c3`] },
    play: { type: 'recall', prompt: 'Answer these.', factIds: [`${p}-f1`, `${p}-f2`, `${p}-f3`, `${p}-f4`] },
    facts: [
      {
        id: `${p}-f1`,
        claimIds: [`${p}-c1`],
        recall: { question: 'Which star system is closest to the Sun?', answer: 'Alpha Centauri', options: ['Alpha Centauri', 'Sirius', 'Vega'] },
        timeline: { event: 'First event', year: 1900 },
        map: { prompt: 'Find it.', featureId: '001', candidates: ['001', '002', '003'] },
        connection: { group: 'Space', item: 'Alpha Centauri' },
      },
      {
        id: `${p}-f2`,
        claimIds: [`${p}-c2`],
        recall: { question: 'Which is the largest ocean?', answer: 'Pacific', options: ['Pacific', 'Atlantic', 'Indian', 'Arctic'] },
        timeline: { event: 'Second event', year: 1950 },
        connection: { group: 'Space', item: 'Sun' },
      },
      {
        id: `${p}-f3`,
        claimIds: [`${p}-c3`],
        recall: { question: 'Which is the highest mountain above sea level?', answer: 'Mount Everest', options: ['Mount Everest', 'K2', 'Denali'] },
        timeline: { event: 'Third event', year: 2000 },
        connection: { group: 'Earth', item: 'Everest' },
      },
      {
        id: `${p}-f4`,
        claimIds: [`${p}-c2`],
        recall: { question: 'Which ocean is the deepest?', answer: 'Pacific', options: ['Pacific', 'Southern', 'Atlantic'] },
        timeline: { event: 'Fourth event', year: 2010 },
        connection: { group: 'Earth', item: 'Pacific' },
      },
    ],
    claims: [
      claim(`${p}-c1`, 'Alpha Centauri is the closest star system to the Sun.'),
      claim(`${p}-c2`, 'The Pacific is the largest and deepest of the oceans.'),
      claim(`${p}-c3`, 'Mount Everest is the highest mountain above sea level.'),
    ],
  };
}

export function fixtureInput(lessons: unknown[] = [fixtureLesson()], course: unknown = fixtureCourse()): CourseInput {
  return {
    course,
    lessons: lessons.map((data, i) => ({ file: `content/lessons/demo/${i}.json`, data })),
    sources: sourcesIndex(),
    sourceTexts: new Map([[OLDID, SOURCE_TEXT]]),
    mapIndex: MAP_IDS.map((id) => ({ id })),
  };
}
