import { describe, expect, it } from 'vitest';
import { validateCourse, type CommonsEntry, type CourseInput, type Issue } from './factcheck';
import { IP_TERMS } from './guard-terms';
import { citationUrl, commonsFileUrl, type Lesson } from './schema';
import { OLDID, SOURCE_TEXT, fixtureCourse, fixtureInput, fixtureLesson } from './test-fixture';

type Mutable = Lesson & Record<string, unknown>;

const errors = (issues: Issue[]) => issues.filter((i) => i.level === 'error');
/** The fixture source text with one more sentence appended. */
const withSource = (sentence: string): Partial<CourseInput> => ({ sourceTexts: new Map([[OLDID, `${SOURCE_TEXT}\n${sentence}`]]) });
const codes = (issues: Issue[]) => [...new Set(errors(issues).map((i) => i.code))].sort();

/** Validates one mutated copy of the fixture lesson. */
function check(mutate: (l: Mutable) => void, course = fixtureCourse(), extra: Partial<CourseInput> = {}): string[] {
  const lesson = structuredClone(fixtureLesson()) as Mutable;
  mutate(lesson);
  return codes(validateCourse({ ...fixtureInput([lesson], course), ...extra }));
}

describe('validateCourse', () => {
  it('accepts the valid fixture with no issues', () => {
    expect(validateCourse(fixtureInput())).toEqual([]);
  });

  it('warns when a chapter has unwritten levels', () => {
    const course = fixtureCourse([
      { id: 'demo-01', gameType: 'recall' },
      { id: 'demo-02', gameType: 'map' },
    ]);
    const issues = validateCourse(fixtureInput([fixtureLesson()], course));
    expect(errors(issues)).toEqual([]);
    expect(issues).toEqual([expect.objectContaining({ level: 'warning', code: 'chapter-incomplete' })]);
  });

  it('reports schema failures in the course and in lessons', () => {
    expect(codes(validateCourse(fixtureInput([], { schemaVersion: 1 })))).toEqual(['schema']);
    expect(check((l) => delete (l as Partial<Lesson>).title)).toEqual(['schema']);
    expect(check((l) => (l.extra = true))).toEqual(['schema']);
  });

  it('reports duplicate ids across the course', () => {
    const course = fixtureCourse([
      { id: 'demo-01', gameType: 'recall' },
      { id: 'demo-02', gameType: 'recall' },
    ]);
    const second = fixtureLesson('demo-02', 2);
    second.facts[0].id = 'demo-01-f1';
    second.play.factIds[0] = 'demo-01-f1';
    expect(codes(validateCourse(fixtureInput([fixtureLesson(), second], course)))).toEqual(['duplicate-id']);
    expect(check((l) => (l.claims[1].id = l.claims[0].id))).toContain('duplicate-id');
  });

  it('checks the lesson against course.json', () => {
    expect(check((l) => (l.order = 2))).toEqual(['level-not-in-course']);
    expect(check(() => undefined, fixtureCourse([{ id: 'other-01', gameType: 'recall' }]))).toEqual(['level-not-in-course']);
    expect(check(() => undefined, fixtureCourse([{ id: 'demo-01', gameType: 'timeline' }]))).toEqual(['game-type-mismatch']);
  });

  it('requires every block to cite known claims', () => {
    expect(check((l) => (l.learn[0].claimIds = []))).toEqual(['uncited-block']);
    expect(check((l) => delete (l.useIt as Partial<Lesson['useIt']>).claimIds)).toEqual(['uncited-block']);
    expect(check((l) => (l.whyItMatters.claimIds = ['nope']))).toEqual(['unknown-claim']);
    expect(check((l) => (l.facts[0].claimIds = ['nope']))).toEqual(['unknown-claim']);
  });

  it('checks citations against the pinned cache', () => {
    expect(
      check((l) => {
        l.claims[0].citation.oldid = 999;
        l.claims[0].citation.url = citationUrl('Test article', 999);
      }),
    ).toEqual(['missing-source']);
    expect(
      check((l) => {
        l.claims[0].citation.article = 'Other article';
        l.claims[0].citation.url = citationUrl('Other article', 1001);
      }),
    ).toEqual(['article-mismatch']);
    expect(check((l) => (l.claims[0].citation.url = 'https://en.wikipedia.org/wiki/Test_article'))).toEqual(['bad-url']);
    expect(check((l) => (l.claims[0].citation.quote = 'Too short'))).toEqual(['quote-length']);
    expect(check((l) => (l.claims[0].citation.quote = 'x'.repeat(301)))).toEqual(['quote-length']);
    expect(check((l) => (l.claims[0].citation.quote = 'Alpha Centauri is the farthest star system.'))).toEqual(['quote-not-found']);
  });

  it('matches quotes after normalization but stays case-sensitive', () => {
    expect(check((l) => (l.claims[0].citation.quote = '  Alpha  Centauri\nis the closest\u00a0star system  '))).toEqual([]);
    expect(check((l) => (l.claims[0].citation.quote = 'The painting \u201cWater Lilies\u201d is a series'))).toEqual([]);
    expect(check((l) => (l.claims[0].citation.quote = 'alpha centauri is the closest star system'))).toEqual(['quote-not-found']);
  });

  it('checks recall options', () => {
    expect(check((l) => (l.facts[0].recall.answer = 'Proxima'))).toEqual(['answer-not-in-options']);
    expect(check((l) => (l.facts[0].recall.options = ['Alpha Centauri', ' alpha  CENTAURI ', 'Vega']))).toEqual(['duplicate-option']);
    expect(check((l) => (l.facts[0].recall.options = ['Alpha Centauri', 'Vega']))).toEqual(['option-count']);
    expect(check((l) => (l.facts[0].recall.options = ['Alpha Centauri', 'A', 'B', 'C', 'D', 'E']))).toEqual(['option-count']);
    expect(check((l) => (l.facts[0].recall.acceptable = ['Alpha Centauri', 'sirius']))).toEqual(['acceptable-collides']);
    expect(check((l) => (l.facts[0].recall.acceptable = ['Alpha Cen']))).toEqual([]);
  });

  it('requires an alternate representation on every fact', () => {
    expect(
      check((l) => {
        delete l.facts[0].timeline;
        delete l.facts[0].map;
        for (const f of l.facts) delete f.connection;
      }),
    ).toEqual(['fact-needs-alternate']);
  });

  it('checks timeline and connections minimums', () => {
    expect(check((l) => (l.facts[1].timeline!.year = 1900))).toEqual(['timeline-insufficient']);
    expect(
      check((l) => {
        delete l.facts[2].timeline;
        delete l.facts[3].timeline;
      }),
    ).toEqual(['timeline-insufficient']);
    expect(check((l) => (l.facts[2].connection!.group = 'Space'))).toEqual(['connections-insufficient']);
  });

  it('checks map features', () => {
    expect(check((l) => (l.facts[0].map!.featureId = '999'))).toEqual(['map-target-not-candidate', 'map-unknown-feature']);
    expect(check((l) => (l.facts[0].map!.featureId = '004'))).toEqual(['map-target-not-candidate']);
    expect(check((l) => (l.facts[0].map!.candidates = ['001', '002', '002']))).toEqual(['duplicate-option']);
    expect(check((l) => (l.facts[0].map!.candidates = ['001', '002']))).toEqual(['option-count']);
  });

  it('checks play coverage, representation, and counts', () => {
    expect(check((l) => l.play.factIds.pop())).toEqual(['play-must-cover-all-facts']);
    expect(check((l) => (l.play.factIds = [...l.play.factIds.slice(0, 3), l.play.factIds[0]]))).toEqual(['play-must-cover-all-facts']);
    const mapCourse = fixtureCourse([{ id: 'demo-01', gameType: 'map' }]);
    expect(check((l) => (l.play.type = 'map'), mapCourse)).toEqual(['play-count', 'play-missing-representation']);
    const timelineCourse = fixtureCourse([{ id: 'demo-01', gameType: 'timeline' }]);
    expect(check((l) => (l.play.type = 'timeline'), timelineCourse)).toEqual([]);
    expect(
      check((l) => {
        l.play.type = 'timeline';
        l.facts.pop();
        l.play.factIds.pop();
        for (const f of l.facts) delete f.connection;
      }, timelineCourse),
    ).toEqual(['play-count']);
    const connCourse = fixtureCourse([{ id: 'demo-01', gameType: 'connections' }]);
    expect(check((l) => (l.play.type = 'connections'), connCourse)).toEqual([]);
  });

  it('rejects banned words in authored text but not in quotes', () => {
    expect(check((l) => (l.host.intro = 'You genius!'))).toEqual(['banned-word']);
    expect(check((l) => (l.facts[0].recall.question = 'Feeling lazy?'))).toEqual(['banned-word']);
    const quote = 'The smart grid is a modern electricity network idea.';
    expect(check((l) => (l.claims[0].citation.quote = quote), fixtureCourse(), withSource(quote))).toEqual([]);
  });

  it('rejects third-party marks everywhere, quotes included', () => {
    const mark = IP_TERMS.map((r) => r.source).find((s) => /^[a-z ]+$/.test(s))!;
    expect(check((l) => (l.learn[0].text = `Unlike ${mark}, this is fine.`))).toEqual(['ip-term']);
    const quote = `A sentence that mentions ${mark} in a source.`;
    expect(check((l) => (l.claims[0].citation.quote = quote), fixtureCourse(), withSource(quote))).toEqual(['ip-term']);
  });

  describe('teaser', () => {
    const teaser = (question: string, claimId = 'demo-01-c3') => (l: Mutable) => (l.teaser = { question, claimId });
    it('accepts a question its lesson answers', () => {
      expect(check(teaser('Which mountain is the highest above sea level?'))).toEqual([]);
    });
    it('requires a question mark, a known and answered claim, and no answer', () => {
      expect(check(teaser('Name the highest mountain.'))).toEqual(['teaser-not-question']);
      expect(check(teaser('Is it high?', 'demo-01-nope'))).toEqual(['teaser-unanswered', 'unknown-claim']);
      expect(
        check((l) => {
          l.claims.push({ ...l.claims[2], id: 'demo-01-c4' });
          l.teaser = { question: 'Is it high?', claimId: 'demo-01-c4' };
        }),
      ).toEqual(['teaser-unanswered']);
      expect(check(teaser('Is Mount Everest the highest mountain?'))).toEqual(['teaser-reveals-answer']);
      expect(check(teaser(`${'Very '.repeat(30)}high?`))).toEqual(['schema']);
    });
  });

  describe('recommend', () => {
    const rec = { kind: 'painting' as const, title: 'Water Lilies', prompt: 'What changes from one canvas to the next?', claimIds: ['demo-01-c4'] };
    /** Adds a claim quoting the painting's title, then sets the recommendation. */
    const recommend = (r: Record<string, unknown>, addClaim = true) => (l: Mutable) => {
      if (addClaim) {
        const quote = 'The painting "Water Lilies" is a series of about 250 oil paintings.';
        l.claims.push({ ...l.claims[0], id: 'demo-01-c4', citation: { ...l.claims[0].citation, quote } });
      }
      l.recommend = { ...rec, ...r } as Lesson['recommend'];
    };
    it('accepts a spoiler-free question whose title a cited quote names', () => {
      expect(check(recommend({}))).toEqual([]);
    });
    it('rejects a statement, an uncited title, unknown claims, and bad kinds', () => {
      expect(check(recommend({ prompt: 'Look at the light.' }))).toEqual(['recommend-not-question']);
      expect(check(recommend({ title: 'Sunflowers' }))).toEqual(['recommend-title-uncited']);
      expect(check(recommend({}, false))).toEqual(['recommend-title-uncited', 'unknown-claim']);
      expect(check(recommend({ kind: 'poster' }))).toEqual(['schema']);
      expect(check(recommend({ claimIds: [] }))).toEqual(['schema']);
    });
  });

  describe('image', () => {
    const title = 'File:Water lilies test.jpg';
    const entry: CommonsEntry = {
      commonsTitle: title,
      commonsUrl: commonsFileUrl(title),
      title: 'Water Lilies',
      artist: 'Claude Monet',
      date: '1906',
      license: 'Public domain',
      width: 960,
      height: 640,
      bytes: 150_000,
      mime: 'image/jpeg',
      fetchedAt: '2026-11-20T00:00:00.000Z',
    };
    const image = {
      file: 'water-lilies-test.jpg',
      alt: 'Pale water lilies floating on a blue-green pond.',
      credit: { title: 'Water Lilies', artist: 'Claude Monet', date: '1906', license: 'Public domain', commonsUrl: entry.commonsUrl },
    };
    const assets = { commons: { 'water-lilies-test.jpg': entry }, imageFiles: new Set(['water-lilies-test.jpg']) };
    const withImage = (patch: (img: typeof image) => void) => (l: Mutable) => {
      const img = structuredClone(image);
      patch(img);
      l.learn[0].image = img;
    };

    it('accepts a recorded public-domain image with full credit', () => {
      expect(check(withImage(() => undefined), fixtureCourse(), assets)).toEqual([]);
    });
    it('requires the file in public/art/commons and commons.json', () => {
      expect(check(withImage(() => undefined))).toEqual(['image-missing-file']);
      expect(check(withImage(() => undefined), fixtureCourse(), { ...assets, imageFiles: new Set() })).toEqual(['image-missing-file']);
    });
    it('requires alt text and every credit field', () => {
      expect(check(withImage((i) => (i.alt = '  ')), fixtureCourse(), assets)).toEqual(['image-empty-alt']);
      expect(check(withImage((i) => (i.credit.artist = '')), fixtureCourse(), assets)).toEqual(['image-credit-empty']);
      expect(check(withImage((i) => (i.credit.date = ' ')), fixtureCourse(), assets)).toEqual(['image-credit-empty']);
    });
    it('allows only public-domain and CC0 licenses that match the record', () => {
      expect(check(withImage((i) => (i.credit.license = 'CC BY-SA 4.0')), fixtureCourse(), assets)).toEqual(['image-license']);
      expect(check(withImage((i) => (i.credit.license = 'CC0')), fixtureCourse(), assets)).toEqual(['image-license']);
      const cc0 = { ...assets, commons: { 'water-lilies-test.jpg': { ...entry, license: 'CC0' } } };
      expect(check(withImage((i) => (i.credit.license = 'CC0')), fixtureCourse(), cc0)).toEqual([]);
      const bad = { ...assets, commons: { 'water-lilies-test.jpg': { ...entry, license: 'CC BY 4.0' } } };
      expect(check(withImage((i) => (i.credit.license = 'CC BY 4.0')), fixtureCourse(), bad)).toEqual(['image-license']);
      for (const ok of ['PD-Art', 'PD-old-100', 'PD-US-expired']) {
        const rec = { ...assets, commons: { 'water-lilies-test.jpg': { ...entry, license: ok } } };
        expect(check(withImage((i) => (i.credit.license = ok)), fixtureCourse(), rec)).toEqual([]);
      }
    });
    it('requires the Commons file page URL', () => {
      expect(check(withImage((i) => (i.credit.commonsUrl = 'https://upload.wikimedia.org/x.jpg')), fixtureCourse(), assets)).toEqual(['image-bad-url']);
      expect(
        check(withImage((i) => (i.credit.commonsUrl = 'https://commons.wikimedia.org/wiki/File:Other.jpg')), fixtureCourse(), assets),
      ).toEqual(['image-bad-url']);
    });
    it('rejects a file name outside the slug pattern', () => {
      expect(check(withImage((i) => (i.file = '../secret.png')), fixtureCourse(), assets)).toEqual(['schema']);
    });
  });
});
