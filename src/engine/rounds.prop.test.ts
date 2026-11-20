import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Fact } from '../content/schema';
import { normalizeAnswer } from './answer';
import {
  buildConnectionsRound,
  buildMapRound,
  buildRecallRound,
  buildReviewRound,
  buildTimelineRound,
  gradeConnections,
  gradeTimeline,
  type BBox,
} from './rounds';
import { availableTypes } from './srs';
import { factArb, lessonFactsArb } from './test-arbs';

const seedArb = fc.nat();
const sorted = (xs: readonly string[]) => xs.slice().sort();

describe('quiz-generation properties', () => {
  it('recall options are a permutation of the content options with the answer once, stable per seed', () => {
    fc.assert(
      fc.property(factArb, seedArb, (fact, seed) => {
        const round = buildRecallRound(fact, seed);
        expect(sorted(round.options)).toEqual(sorted(fact.recall.options));
        expect(round.options.filter((o) => o === fact.recall.answer)).toHaveLength(1);
        expect(buildRecallRound(fact, seed).options).toEqual(round.options);
        expect(round.mode).toBe(fact.recall.acceptable ? 'fill' : 'choice');
      }),
    );
  });

  it('the timeline solution is sorted by year and the items are a permutation of the facts', () => {
    fc.assert(
      fc.property(lessonFactsArb.filter((l) => l.hasTimeline), seedArb, ({ facts }, seed) => {
        const round = buildTimelineRound(facts, seed);
        expect(sorted(round.items.map((i) => i.factId))).toEqual(sorted(facts.map((f) => f.id)));
        expect(sorted(round.solution)).toEqual(sorted(facts.map((f) => f.id)));
        const year = new Map(facts.map((f) => [f.id, f.timeline!.year]));
        for (let i = 1; i < round.solution.length; i++) {
          expect(year.get(round.solution[i - 1])!).toBeLessThanOrEqual(year.get(round.solution[i])!);
        }
        expect(Object.values(gradeTimeline(round, round.solution)).every(Boolean)).toBe(true);
      }),
    );
  });

  it('each connections item belongs to exactly one group, with at least 2 groups', () => {
    fc.assert(
      fc.property(lessonFactsArb.filter((l) => l.hasConnections), seedArb, ({ facts }, seed) => {
        const round = buildConnectionsRound(facts, seed);
        expect(round.groups.length).toBeGreaterThanOrEqual(2);
        expect(new Set(round.groups).size).toBe(round.groups.length);
        expect(sorted(round.items.map((i) => i.factId))).toEqual(sorted(facts.map((f) => f.id)));
        for (const item of round.items) {
          expect(round.groups.filter((g) => g === round.solution[item.factId])).toHaveLength(1);
        }
        expect(Object.values(gradeConnections(round, round.solution)).every(Boolean)).toBe(true);
      }),
    );
  });

  it('the map target is among the unique candidates and the view box covers them', () => {
    fc.assert(
      fc.property(factArb.filter((f) => f.map !== undefined), seedArb, (fact, seed) => {
        const boxes: Record<string, BBox> = {};
        fact.map!.candidates.forEach((c, i) => (boxes[c] = [i * 10, i * 5, i * 10 + 8, i * 5 + 4]));
        const round = buildMapRound(fact, seed, boxes);
        expect(round.candidates).toContain(round.target);
        expect(new Set(round.candidates).size).toBe(round.candidates.length);
        const [x, y, w, h] = round.viewBox!;
        for (const c of round.candidates) {
          const b = boxes[c];
          expect(b[0]).toBeGreaterThanOrEqual(x);
          expect(b[1]).toBeGreaterThanOrEqual(y);
          expect(b[2]).toBeLessThanOrEqual(x + w);
          expect(b[3]).toBeLessThanOrEqual(y + h);
        }
      }),
    );
  });

  it('review rounds include the subject fact and use the requested type', () => {
    fc.assert(
      fc.property(lessonFactsArb, fc.nat(), seedArb, ({ facts }, pick, seed) => {
        const subject: Fact = facts[pick % facts.length];
        for (const type of availableTypes(subject)) {
          const review = buildReviewRound(subject, facts, type, seed);
          expect(review.type).toBe(type);
          expect(review.round.type).toBe(type);
          expect(review.subjectFactId).toBe(subject.id);
          const r = review.round;
          const ids = r.type === 'recall' || r.type === 'map' ? [r.factId] : r.items.map((i) => i.factId);
          expect(ids).toContain(subject.id);
          if (r.type === 'timeline') expect(r.items.length).toBeLessThanOrEqual(4);
          if (r.type === 'connections') expect(r.groups.length).toBe(2);
        }
      }),
    );
  });

  it('normalizeAnswer is idempotent', () => {
    fc.assert(
      fc.property(fc.oneof(fc.string({ unit: 'grapheme', maxLength: 40 }), fc.string({ unit: 'binary', maxLength: 40 })), (s) => {
        const once = normalizeAnswer(s);
        expect(normalizeAnswer(once)).toBe(once);
      }),
    );
  });
});
