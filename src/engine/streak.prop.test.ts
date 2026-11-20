import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MS_PER_DAY, civilDate, civilDayNumber, localToUtc } from '../shared/time';
import { TZ_POOL } from '../shared/tz-pool';
import { MAX_FREEZES, dayGap, displayStreak, initialStreak, recordGoal, type StreakState } from './streak';

const tzArb = fc.constantFrom(...TZ_POOL);
/** Civil-day numbers in 2020..2030. */
const dayArb = fc.integer({ min: Math.floor(Date.UTC(2020, 0, 1) / MS_PER_DAY), max: Math.floor(Date.UTC(2030, 10, 1) / MS_PER_DAY) });
const minuteArb = fc.integer({ min: 0, max: 1439 });

const instantOn = (tz: string, day: number, minute: number) => {
  const d = civilDate(day);
  return localToUtc(tz, d.year, d.month, d.day, Math.floor(minute / 60), minute % 60);
};

/** A completion: days since the previous one (0 = same day), local minute, and zone. */
const stepArb = fc.record({ advance: fc.integer({ min: 0, max: 5 }), minute: minuteArb, tz: tzArb });

const stateArb: fc.Arbitrary<StreakState> = fc
  .record({ count: fc.integer({ min: 1, max: 400 }), freezes: fc.integer({ min: 0, max: MAX_FREEZES }), day: dayArb, minute: minuteArb, tz: tzArb })
  .map(({ count, freezes, day, minute, tz }) => ({ count, best: count, freezes, last: { at: instantOn(tz, day, minute), tz } }));

describe('streak properties', () => {
  it('stationary daily completions at random local times give count == days', () => {
    fc.assert(
      fc.property(tzArb, dayArb, fc.array(minuteArb, { minLength: 1, maxLength: 60 }), (tz, start, minutes) => {
        let s = initialStreak();
        minutes.forEach((m, i) => (s = recordGoal(s, instantOn(tz, start + i, m), tz)));
        expect(s.count).toBe(minutes.length);
        expect(s.best).toBe(minutes.length);
      }),
    );
  });

  it('a repeat completion on the same day never changes state', () => {
    fc.assert(
      fc.property(tzArb, dayArb, minuteArb, minuteArb, (tz, day, m1, m2) => {
        const [a, b] = m1 <= m2 ? [m1, m2] : [m2, m1];
        const s = recordGoal(initialStreak(), instantOn(tz, day, a), tz);
        expect(recordGoal(s, instantOn(tz, day, b), tz)).toEqual(s);
      }),
    );
  });

  it('count rises by at most 1 per completion and freezes stay within 0..2', () => {
    fc.assert(
      fc.property(dayArb, fc.array(stepArb, { minLength: 1, maxLength: 40 }), (start, steps) => {
        let s = initialStreak();
        let day = start;
        for (const step of steps) {
          day += step.advance;
          const next = recordGoal(s, instantOn(step.tz, day, step.minute), step.tz);
          expect(next.count).toBeLessThanOrEqual(s.count + 1);
          expect(next.freezes).toBeGreaterThanOrEqual(0);
          expect(next.freezes).toBeLessThanOrEqual(MAX_FREEZES);
          expect(next.best).toBeGreaterThanOrEqual(next.count);
          s = next;
        }
      }),
    );
  });

  it('a gap of k missed days with f freezes continues the streak iff f >= k', () => {
    fc.assert(
      fc.property(stateArb, fc.integer({ min: 0, max: 5 }), minuteArb, (s, k, minute) => {
        const tz = s.last!.tz;
        // Complete again k + 1 civil days after the last completion, in the same zone.
        const now = instantOn(tz, civilDayNumber(s.last!.at, tz) + k + 1, minute);
        expect(dayGap(s.last!, now, tz)).toBe(k + 1);
        const next = recordGoal(s, now, tz);
        expect(next.count === s.count + 1).toBe(s.freezes >= k);
        if (next.count !== s.count + 1) expect(next.count).toBe(1);
      }),
    );
  });

  it('changing zone never lowers the outcome compared with the old zone alone', () => {
    fc.assert(
      fc.property(stateArb, fc.integer({ min: 0, max: 4 * MS_PER_DAY }), tzArb, (s, delta, tzNew) => {
        const now = s.last!.at + delta;
        const oldTz = s.last!.tz;
        expect(displayStreak(s, now, tzNew)).toBeGreaterThanOrEqual(displayStreak(s, now, oldTz));
        const moved = recordGoal(s, now, tzNew);
        const stayed = recordGoal(s, now, oldTz);
        if (moved === s) {
          // The new zone says today's goal is already done, so the streak is kept as is.
          expect(dayGap(s.last!, now, tzNew)).toBeLessThanOrEqual(0);
        } else {
          expect(moved.count).toBeGreaterThanOrEqual(stayed.count);
        }
      }),
    );
  });

  it('displayStreak is never negative', () => {
    fc.assert(
      fc.property(stateArb, fc.integer({ min: -2 * MS_PER_DAY, max: 40 * MS_PER_DAY }), tzArb, (s, delta, tz) => {
        expect(displayStreak(s, s.last!.at + delta, tz)).toBeGreaterThanOrEqual(0);
      }),
    );
  });
});
