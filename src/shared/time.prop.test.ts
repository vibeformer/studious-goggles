import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  MS_PER_DAY,
  MS_PER_MINUTE,
  civilDate,
  civilDayNumber,
  effectiveReminderMinute,
  formatHHMM,
  inQuietHours,
  localToUtc,
  nextReminderAt,
  offsetMinutes,
  zonedParts,
  type QuietHours,
} from './time';
import { TZ_POOL } from './tz-pool';

const START = Date.UTC(2020, 0, 1);
const END = Date.UTC(2030, 11, 31);

const tzArb = fc.constantFrom(...TZ_POOL);
const instantArb = fc.integer({ min: START, max: END });
const hhmmArb = fc.integer({ min: 0, max: 1439 }).map(formatHHMM);
const quietArb: fc.Arbitrary<QuietHours | null> = fc.option(fc.record({ start: hhmmArb, end: hhmmArb }), { nil: null });

const wallOf = (atMs: number, tz: string) => {
  const p = zonedParts(atMs, tz);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
};

/** Spring-forward transitions (offset increases) per zone, found by a daily scan and a minute bisection. */
function gapsFor(tz: string): { at: number; from: number; to: number }[] {
  const out: { at: number; from: number; to: number }[] = [];
  let prev = offsetMinutes(START, tz);
  for (let t = START + MS_PER_DAY; t <= END; t += MS_PER_DAY) {
    const cur = offsetMinutes(t, tz);
    if (cur > prev) {
      let lo = t - MS_PER_DAY;
      let hi = t;
      while (hi - lo > MS_PER_MINUTE) {
        const mid = lo + Math.floor((hi - lo) / 2 / MS_PER_MINUTE) * MS_PER_MINUTE;
        if (offsetMinutes(mid, tz) === prev) lo = mid;
        else hi = mid;
      }
      out.push({ at: hi, from: prev, to: cur });
    }
    prev = cur;
  }
  return out;
}

const GAPS = TZ_POOL.flatMap((tz) => gapsFor(tz).map((g) => ({ tz, ...g })));

describe('time properties', () => {
  it('civilDayNumber is monotonic non-decreasing for a fixed zone', () => {
    fc.assert(
      fc.property(tzArb, instantArb, instantArb, (tz, a, b) => {
        const [t1, t2] = a <= b ? [a, b] : [b, a];
        expect(civilDayNumber(t1, tz)).toBeLessThanOrEqual(civilDayNumber(t2, tz));
      }),
    );
  });

  it('localToUtc round-trips the local time of any instant (earliest occurrence)', () => {
    fc.assert(
      fc.property(tzArb, instantArb, (tz, t) => {
        const p = zonedParts(t, tz);
        const back = localToUtc(tz, p.year, p.month, p.day, p.hour, p.minute);
        expect(wallOf(back, tz)).toBe(Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute));
        expect(back).toBeLessThanOrEqual(t - (t % MS_PER_MINUTE));
      }),
    );
  });

  it('any local time resolves to itself or to a time after a gap within 60 minutes', () => {
    fc.assert(
      fc.property(tzArb, instantArb, fc.integer({ min: 0, max: 1439 }), (tz, t, minute) => {
        const d = civilDate(civilDayNumber(t, tz));
        const requested = Date.UTC(d.year, d.month - 1, d.day, Math.floor(minute / 60), minute % 60);
        const got = wallOf(localToUtc(tz, d.year, d.month, d.day, Math.floor(minute / 60), minute % 60), tz);
        expect(got - requested).toBeGreaterThanOrEqual(0);
        expect(got - requested).toBeLessThanOrEqual(60 * MS_PER_MINUTE);
      }),
    );
  });

  it('gap times resolve to the first instant after the gap', () => {
    expect(GAPS.length).toBeGreaterThan(50);
    fc.assert(
      fc.property(fc.constantFrom(...GAPS), fc.double({ min: 0, max: 1, noNaN: true, maxExcluded: true }), (g, frac) => {
        const gapMinutes = g.to - g.from;
        const into = Math.floor(frac * gapMinutes);
        const wall = g.at + g.from * MS_PER_MINUTE + into * MS_PER_MINUTE; // a local time that does not exist
        const w = new Date(wall);
        const got = localToUtc(g.tz, w.getUTCFullYear(), w.getUTCMonth() + 1, w.getUTCDate(), w.getUTCHours(), w.getUTCMinutes());
        expect(got).toBe(g.at);
        const shift = wallOf(got, g.tz) - wall;
        expect(shift).toBeGreaterThan(0);
        expect(shift).toBeLessThanOrEqual(60 * MS_PER_MINUTE);
      }),
    );
  });

  it('nextReminderAt is in the future, within 49 h, and at the reminder outside quiet hours', () => {
    fc.assert(
      fc.property(tzArb, instantArb, hhmmArb, quietArb, (tz, now, reminder, quiet) => {
        const at = nextReminderAt(now, reminder, tz, quiet);
        expect(at).toBeGreaterThan(now);
        expect(at).toBeLessThanOrEqual(now + 49 * 3_600_000);
        const target = effectiveReminderMinute(reminder, quiet);
        const p = zonedParts(at, tz);
        const local = p.hour * 60 + p.minute;
        if (local === target) {
          if (quiet) expect(inQuietHours(local, quiet)).toBe(false);
        } else {
          // Only a DST gap may move the time, and only forward by up to 60 minutes.
          const requested = Date.UTC(p.year, p.month - 1, p.day, Math.floor(target / 60), target % 60);
          const shift = wallOf(at, tz) - requested;
          expect(shift).toBeGreaterThan(0);
          expect(shift).toBeLessThanOrEqual(60 * MS_PER_MINUTE);
          const back = zonedParts(localToUtc(tz, p.year, p.month, p.day, Math.floor(target / 60), target % 60), tz);
          expect(back.hour * 60 + back.minute).not.toBe(target);
        }
      }),
    );
  });

  it('consecutive nextReminderAt calls land on distinct civil days', () => {
    fc.assert(
      fc.property(tzArb, instantArb, hhmmArb, quietArb, (tz, now, reminder, quiet) => {
        const first = nextReminderAt(now, reminder, tz, quiet);
        const second = nextReminderAt(first, reminder, tz, quiet);
        expect(civilDayNumber(second, tz)).toBeGreaterThan(civilDayNumber(first, tz));
      }),
    );
  });
});
