import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { GAME_TYPES, type Fact, type GameType } from '../content/schema';
import { INTERVALS, MAX_STAGE, availableTypes, learnFact, pickReviewType, reviewFact, type FactState } from './srs';
import { factArb } from './test-arbs';

const typeArb = fc.constantFrom<GameType>(...GAME_TYPES);
const todayArb = fc.integer({ min: 18_000, max: 22_000 });

const stateArb: fc.Arbitrary<FactState> = fc.record({
  factId: fc.constant('f'),
  lessonId: fc.constant('l'),
  stage: fc.integer({ min: 0, max: MAX_STAGE }),
  dueDay: todayArb,
  lastType: typeArb,
  reviews: fc.nat(50),
  lapses: fc.nat(50),
  learnedDay: todayArb,
});

describe('srs properties', () => {
  it('a review is always due after today and keeps the stage within 0..4', () => {
    fc.assert(
      fc.property(stateArb, fc.boolean(), typeArb, todayArb, (s, correct, type, today) => {
        const next = reviewFact(s, correct, type, today);
        expect(next.dueDay).toBeGreaterThan(today);
        expect(next.stage).toBeGreaterThanOrEqual(0);
        expect(next.stage).toBeLessThanOrEqual(MAX_STAGE);
        expect(next.lastType).toBe(type);
      }),
    );
  });

  it('a correct answer never shortens the interval; a miss is never longer than any correct interval', () => {
    fc.assert(
      fc.property(stateArb, typeArb, todayArb, (s, type, today) => {
        const right = reviewFact(s, true, type, today).dueDay - today;
        const wrong = reviewFact(s, false, type, today).dueDay - today;
        expect(right).toBeGreaterThanOrEqual(INTERVALS[s.stage]);
        for (const i of INTERVALS) expect(wrong).toBeLessThanOrEqual(i);
        expect(wrong).toBeLessThanOrEqual(right);
      }),
    );
  });

  it('all-correct answers give intervals 1, 3, 7, 14, 30, 30, ...', () => {
    fc.assert(
      fc.property(typeArb, todayArb, fc.integer({ min: 6, max: 12 }), (type, start, n) => {
        let s = learnFact('f', 'l', type, start);
        const intervals = [s.dueDay - start];
        for (let i = 1; i < n; i++) {
          const day = s.dueDay;
          s = reviewFact(s, true, type, day);
          intervals.push(s.dueDay - day);
        }
        expect(intervals).toEqual([1, 3, 7, 14, 30, ...Array(n - 5).fill(30)]);
      }),
    );
  });

  it('pickReviewType differs from the last type and is always available', () => {
    fc.assert(
      fc.property(factArb, fc.nat(), (fact: Fact, seed) => {
        for (const last of availableTypes(fact)) {
          const t = pickReviewType(fact, last, seed);
          expect(t).not.toBe(last);
          expect(availableTypes(fact)).toContain(t);
        }
      }),
    );
  });
});
