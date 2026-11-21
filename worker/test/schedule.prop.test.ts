import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { civilDayNumber, effectiveReminderMinute, formatHHMM, inQuietHours, localToUtc, zonedParts, type QuietHours } from '../../src/shared/time';
import { TZ_POOL } from '../../src/shared/tz-pool';
import { computeNextSend, type ScheduleFields } from '../src/schedule';

const MIN = 60_000;
const HOUR = 60 * MIN;
const START = Date.UTC(2020, 0, 1);
const END = Date.UTC(2030, 11, 31);

const tzArb = fc.constantFrom(...TZ_POOL);
const instantArb = fc.integer({ min: START, max: END });
/** What the Worker accepts: a reminder on the quarter hour. */
const reminderArb = fc.integer({ min: 0, max: 95 }).map((q) => formatHHMM(q * 15));
const quietArb: fc.Arbitrary<QuietHours | null> = fc.option(
  fc.record({ start: fc.integer({ min: 0, max: 1439 }).map(formatHHMM), end: fc.integer({ min: 0, max: 1439 }).map(formatHHMM) }),
  { nil: null },
);
const rowArb = fc.record({ tz: tzArb, reminder: reminderArb, quiet: quietArb }).map(
  ({ tz, reminder, quiet }): ScheduleFields => ({ reminder_time: reminder, time_zone: tz, quiet_start: quiet?.start ?? null, quiet_end: quiet?.end ?? null }),
);
/** A cron run up to 15 minutes (one cron interval) after the knock was due. */
const lateArb = fc.integer({ min: 0, max: 15 * MIN - 1 });

const quietOf = (r: ScheduleFields): QuietHours | null => (r.quiet_start !== null && r.quiet_end !== null ? { start: r.quiet_start, end: r.quiet_end } : null);
const wallOf = (atMs: number, tz: string) => {
  const p = zonedParts(atMs, tz);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
};

/** The send time is the effective reminder, outside quiet hours; only a DST gap may push it later (by up to an hour). */
function expectAtReminder(at: number, row: ScheduleFields) {
  const target = effectiveReminderMinute(row.reminder_time, quietOf(row));
  const p = zonedParts(at, row.time_zone);
  const local = p.hour * 60 + p.minute;
  const quiet = quietOf(row);
  if (local === target) {
    if (quiet) expect(inQuietHours(local, quiet)).toBe(false);
    return;
  }
  const requested = Date.UTC(p.year, p.month - 1, p.day, Math.floor(target / 60), target % 60);
  const shift = wallOf(at, row.time_zone) - requested;
  expect(shift).toBeGreaterThan(0);
  expect(shift).toBeLessThanOrEqual(HOUR);
  // And the requested local time really does not exist that day.
  const back = zonedParts(localToUtc(row.time_zone, p.year, p.month, p.day, Math.floor(target / 60), target % 60), row.time_zone);
  expect(back.hour * 60 + back.minute).not.toBe(target);
}

describe('computeNextSend properties', () => {
  it('a new subscription is scheduled after now, within 49 hours, at the reminder outside quiet hours', () => {
    fc.assert(
      fc.property(rowArb, instantArb, (row, now) => {
        const at = computeNextSend(row, now);
        expect(at).toBeGreaterThan(now);
        expect(at).toBeLessThanOrEqual(now + 49 * HOUR);
        expectAtReminder(at, row);
      }),
    );
  });

  it('after each knock, the next one is after the cron run, on a later civil day, and DST-safe', () => {
    fc.assert(
      fc.property(rowArb, instantArb, fc.array(lateArb, { minLength: 1, maxLength: 5 }), (row, now, lates) => {
        let due = computeNextSend(row, now);
        for (const late of lates) {
          const cronAt = due + late;
          const next = computeNextSend({ ...row, next_send_at: due }, cronAt);
          expect(next).toBeGreaterThan(cronAt);
          expect(civilDayNumber(next, row.time_zone)).toBe(civilDayNumber(due, row.time_zone) + 1);
          // One civil day apart, give or take a DST change and a gap shift.
          expect(next - due).toBeGreaterThanOrEqual(22 * HOUR);
          expect(next - due).toBeLessThanOrEqual(26 * HOUR);
          expectAtReminder(next, row);
          due = next;
        }
      }),
    );
  });

  it('a very late cron run never schedules a knock in the past', () => {
    fc.assert(
      fc.property(rowArb, instantArb, fc.integer({ min: 0, max: 72 * HOUR }), (row, now, late) => {
        const due = computeNextSend(row, now);
        const next = computeNextSend({ ...row, next_send_at: due }, due + late);
        expect(next).toBeGreaterThan(due + late);
        expect(civilDayNumber(next, row.time_zone)).toBeGreaterThan(civilDayNumber(due, row.time_zone));
        expectAtReminder(next, row);
      }),
    );
  });
});
