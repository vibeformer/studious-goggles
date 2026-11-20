/** fast-check arbitraries for schema-valid facts and lessons (test-only helper). */
import fc from 'fast-check';
import type { Fact } from '../content/schema';

const word = fc.string({ minLength: 1, maxLength: 12 }).filter((s) => s.trim().length > 0);
const slugPart = fc.stringMatching(/^[a-z0-9]{1,8}$/);

/** 3..5 distinct options, the first of which is the answer. */
const recallArb: fc.Arbitrary<Fact['recall']> = fc
  .uniqueArray(word, { minLength: 3, maxLength: 5, selector: (s) => s.trim().toLowerCase() })
  .chain((options) =>
    fc.record({
      question: word,
      answer: fc.constant(options[0]),
      options: fc.shuffledSubarray(options, { minLength: options.length, maxLength: options.length }),
      acceptable: fc.option(fc.constant<string[]>([options[0]]), { nil: undefined }),
    }),
  )
  .map(({ acceptable, ...r }) => (acceptable ? { ...r, acceptable } : r));

const mapArb = fc
  .uniqueArray(fc.stringMatching(/^[0-9]{3}$/), { minLength: 3, maxLength: 6 })
  .chain((ids) => fc.record({ prompt: word, featureId: fc.constantFrom(...ids), candidates: fc.constant(ids) }));

/** Any single fact with recall plus at least one alternate representation. */
export const factArb: fc.Arbitrary<Fact> = fc
  .record({
    id: slugPart.map((s) => `f-${s}`),
    claimIds: fc.constant<string[]>(['c1']),
    recall: recallArb,
    timeline: fc.option(fc.record({ event: word, year: fc.integer({ min: -3000, max: 2030 }) }), { nil: undefined }),
    map: fc.option(mapArb, { nil: undefined }),
    connection: fc.option(fc.record({ group: word, item: word }), { nil: undefined }),
  })
  .map((f) => {
    const out: Fact = { id: f.id, claimIds: f.claimIds, recall: f.recall };
    if (f.timeline) out.timeline = f.timeline;
    if (f.map) out.map = f.map;
    if (f.connection) out.connection = f.connection;
    if (!out.timeline && !out.map && !out.connection) out.map = { prompt: 'Where?', featureId: '001', candidates: ['001', '002', '003'] };
    return out;
  });

export interface LessonFacts {
  facts: Fact[];
  hasTimeline: boolean;
  hasConnections: boolean;
  hasMap: boolean;
}

/**
 * The facts of one lesson that pass the fact-check rules: unique ids; when timeline is used,
 * every fact has a distinct year; when connections are used, 2..3 groups with at least 2 items each.
 */
export const lessonFactsArb: fc.Arbitrary<LessonFacts> = fc
  .record({
    n: fc.integer({ min: 4, max: 8 }),
    hasTimeline: fc.boolean(),
    hasConnections: fc.boolean(),
    hasMap: fc.boolean(),
  })
  .map((r) => (r.hasTimeline || r.hasConnections || r.hasMap ? r : { ...r, hasMap: true }))
  .chain(({ n, hasTimeline, hasConnections, hasMap }) =>
    fc
      .record({
        recalls: fc.array(recallArb, { minLength: n, maxLength: n }),
        years: fc.uniqueArray(fc.integer({ min: -3000, max: 2030 }), { minLength: n, maxLength: n }),
        events: fc.array(word, { minLength: n, maxLength: n }),
        groupCount: fc.integer({ min: 2, max: Math.min(3, Math.floor(n / 2)) }),
        groupNames: fc.uniqueArray(word, { minLength: 3, maxLength: 3, selector: (s) => s.trim().toLowerCase() }),
        items: fc.array(word, { minLength: n, maxLength: n }),
        maps: fc.array(mapArb, { minLength: n, maxLength: n }),
      })
      .map(({ recalls, years, events, groupCount, groupNames, items, maps }) => {
        const facts: Fact[] = recalls.map((recall, i) => {
          const f: Fact = { id: `l-f${i + 1}`, claimIds: ['c1'], recall };
          if (hasTimeline) f.timeline = { event: events[i], year: years[i] };
          if (hasConnections) f.connection = { group: groupNames[i % groupCount], item: items[i] };
          if (hasMap) f.map = maps[i];
          return f;
        });
        return { facts, hasTimeline, hasConnections, hasMap };
      }),
  );
