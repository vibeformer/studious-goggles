import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { validateCourse, type CourseInput, type IssueCode } from './factcheck';
import { normalize, quoteFound } from './normalize';
import { citationUrl, type Course, type GameType, type Lesson } from './schema';

/** Plain words that can never match a guarded term. */
const VOCAB = ['amber', 'basin', 'cedar', 'delta', 'ember', 'fjord', 'grove', 'harbor', 'island', 'jungle', 'kelp', 'lagoon', 'mesa', 'oasis', 'prairie', 'quarry', 'ridge', 'tundra', 'valley', 'zenith'];
const word = fc.constantFrom(...VOCAB);
const phrase = fc.array(word, { minLength: 2, maxLength: 6 }).map((w) => w.join(' '));
const sentence = fc.array(word, { minLength: 6, maxLength: 20 }).map((w) => `${w.join(' ')}.`);
const MAP_IDS = ['001', '002', '003', '004', '005'];
const ARTICLE = 'Generated article';
const OLDID = 7;

interface Generated {
  input: CourseInput;
  lesson: Lesson;
}

/** A valid course with one lesson: quotes are substrings of a generated source text. */
const validArb: fc.Arbitrary<Generated> = fc
  .record({
    source: fc.array(sentence, { minLength: 3, maxLength: 8 }).map((s) => s.join(' ')),
    cuts: fc.array(fc.tuple(fc.nat(), fc.integer({ min: 20, max: 300 })), { minLength: 1, maxLength: 4 }),
    type: fc.constantFrom<GameType>('recall', 'map', 'timeline'),
    facts: fc.integer({ min: 4, max: 5 }).chain((n) =>
      fc.tuple(
        fc.array(fc.uniqueArray(word, { minLength: 3, maxLength: 5 }), { minLength: n, maxLength: n }),
        fc.uniqueArray(fc.integer({ min: -3000, max: 2030 }), { minLength: n, maxLength: n }),
        fc.array(fc.tuple(phrase, fc.constantFrom(...MAP_IDS)), { minLength: n, maxLength: n }),
      ),
    ),
    texts: fc.array(phrase, { minLength: 6, maxLength: 6 }),
  })
  .map(({ source, cuts, type, facts: [options, years, extras], texts }) => {
    const claims = cuts.map(([start, len], i) => {
      const from = start % (source.length - 20);
      const quote = source.slice(from, Math.min(source.length, from + len));
      return { id: `gen-01-c${i}`, text: texts[0], citation: { article: ARTICLE, oldid: OLDID, url: citationUrl(ARTICLE, OLDID), quote } };
    });
    const claimIds = claims.map((c) => c.id);
    const facts = options.map((opts, i) => ({
      id: `gen-01-f${i}`,
      claimIds: [claimIds[i % claimIds.length]],
      recall: { question: `${extras[i][0]}?`, answer: opts[0], options: opts },
      timeline: { event: extras[i][0], year: years[i] },
      map: { prompt: extras[i][0], featureId: extras[i][1], candidates: MAP_IDS },
    }));
    const lesson: Lesson = {
      schemaVersion: 1,
      id: 'gen-01',
      chapterId: 'gen',
      order: 1,
      title: texts[1],
      reviewed: false,
      interests: ['geography'],
      host: { intro: texts[2], outro: texts[3] },
      learn: [{ text: texts[4], claimIds }],
      whyItMatters: { text: texts[5], claimIds: [claimIds[0]] },
      useIt: { text: texts[5], claimIds: [claimIds[0]] },
      play: { type, prompt: texts[1], factIds: facts.map((f) => f.id) },
      facts,
      claims,
    };
    const course: Course = {
      schemaVersion: 1,
      id: 'world-foundations',
      title: 'Generated',
      chapters: [
        { id: 'gen', order: 1, title: 'Gen', spineTitle: 'Gen', interests: ['geography'], stretch: false, levels: [{ id: 'gen-01', order: 1, title: 'Gen', gameType: type, suggestedArticles: [] }] },
      ],
    };
    const input: CourseInput = {
      course,
      lessons: [{ file: 'gen.json', data: lesson }],
      sources: { [ARTICLE]: { oldid: OLDID, url: citationUrl(ARTICLE, OLDID), fetchedAt: '2026-01-01T00:00:00.000Z', chars: source.length, license: 'CC BY-SA 4.0' } },
      sourceTexts: new Map([[OLDID, source]]),
      mapIndex: MAP_IDS.map((id) => ({ id })),
    };
    return { input, lesson };
  });

function codesAfter(g: Generated, mutate: (l: Lesson & Record<string, unknown>) => void): IssueCode[] {
  const lesson = structuredClone(g.lesson) as Lesson & Record<string, unknown>;
  mutate(lesson);
  return validateCourse({ ...g.input, lessons: [{ file: 'gen.json', data: lesson }] })
    .filter((i) => i.level === 'error')
    .map((i) => i.code);
}

describe('fact-check properties', () => {
  it('valid generated lessons produce no errors', () => {
    fc.assert(
      fc.property(validArb, (g) => {
        expect(validateCourse(g.input).filter((i) => i.level === 'error')).toEqual([]);
      }),
    );
  });

  it('dropping the claimIds of any block gives uncited-block', () => {
    fc.assert(
      fc.property(validArb, fc.constantFrom('learn', 'whyItMatters', 'useIt'), (g, block) => {
        const codes = codesAfter(g, (l) => {
          if (block === 'learn') l.learn[0].claimIds = [];
          else l[block].claimIds = [];
        });
        expect(codes).toContain('uncited-block');
      }),
    );
  });

  it('altering one character of a quote gives quote-not-found', () => {
    fc.assert(
      fc.property(validArb, fc.nat(), fc.nat(), (g, ci, pos) => {
        const codes = codesAfter(g, (l) => {
          const c = l.claims[ci % l.claims.length].citation;
          const at = pos % c.quote.length;
          c.quote = c.quote.slice(0, at) + 'Q' + c.quote.slice(at + 1);
        });
        expect(codes).toContain('quote-not-found');
      }),
    );
  });

  it('removing the answer from the options gives answer-not-in-options', () => {
    fc.assert(
      fc.property(validArb, fc.nat(), (g, fi) => {
        const codes = codesAfter(g, (l) => {
          const r = l.facts[fi % l.facts.length].recall;
          r.options = r.options.map((o) => (o === r.answer ? 'xylophone' : o));
        });
        expect(codes).toContain('answer-not-in-options');
      }),
    );
  });

  it('a duplicated option with case and space variation gives duplicate-option', () => {
    fc.assert(
      fc.property(validArb, fc.nat(), fc.constantFrom(' ', '  ', '\t'), (g, fi, pad) => {
        const codes = codesAfter(g, (l) => {
          const r = l.facts[fi % l.facts.length].recall;
          r.options[r.options.length - 1] = `${pad}${r.options[0].toUpperCase()}${pad}`;
        });
        expect(codes).toContain('duplicate-option');
      }),
    );
  });

  it('deleting a required field gives schema', () => {
    const deletions: Array<(l: Lesson & Record<string, unknown>) => void> = [
      (l) => delete (l as Partial<Lesson>).title,
      (l) => delete (l as Partial<Lesson>).host,
      (l) => delete (l as Partial<Lesson>).play,
      (l) => delete (l as Partial<Lesson>).schemaVersion,
      (l) => delete (l.facts[0].recall as Partial<Lesson['facts'][0]['recall']>).question,
      (l) => delete (l.claims[0].citation as Partial<Lesson['claims'][0]['citation']>).oldid,
      (l) => delete (l.useIt as Partial<Lesson['useIt']>).text,
    ];
    fc.assert(
      fc.property(validArb, fc.constantFrom(...deletions), (g, del) => {
        expect(codesAfter(g, del)).toContain('schema');
      }),
    );
  });

  it('normalize is idempotent', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary' }), (s) => {
        expect(normalize(normalize(s))).toBe(normalize(s));
      }),
    );
  });

  it('quotes match despite curly quotes, dashes, and extra whitespace', () => {
    const token = fc.constantFrom(...VOCAB, "it's", '"quoted"', 'well-known', '1990-2000');
    const gap = fc.constantFrom(' ', '  ', '\t', '\n', '\u00a0', ' \n ');
    const fancy = (t: string) => t.replace(/'/g, '\u2019').replace(/"(\w+)"/, '\u201c$1\u201d').replace('-', '\u2013');
    fc.assert(
      fc.property(fc.array(fc.tuple(token, gap), { minLength: 4, maxLength: 12 }), fc.boolean(), (parts, curlySource) => {
        const plain = parts.map(([t]) => t).join(' ');
        const varied = ` ${parts.map(([t, g]) => fancy(t) + g).join('')}`;
        const [source, quote] = curlySource ? [varied, plain] : [`Before. ${plain} After.`, varied];
        expect(quoteFound(quote, normalize(source))).toBe(true);
      }),
    );
  });
});
