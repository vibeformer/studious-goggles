/**
 * Pure time-zone and civil-day math shared by the app, the service worker, and the Worker.
 * No function reads the clock; every instant is passed in as epoch milliseconds.
 */

export const MS_PER_MINUTE = 60_000;
export const MS_PER_DAY = 86_400_000;

export interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

/** Quiet hours as local HH:MM strings. The end is exclusive; start === end means none. */
export interface QuietHours {
  start: string;
  end: string;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(tz: string): Intl.DateTimeFormat {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatters.set(tz, f);
  }
  return f;
}

/** The local wall-clock fields of an instant in a time zone. */
export function zonedParts(atMs: number, tz: string): ZonedParts {
  const out: ZonedParts = { year: 0, month: 0, day: 0, hour: 0, minute: 0, second: 0 };
  for (const p of formatterFor(tz).formatToParts(atMs)) {
    switch (p.type) {
      case 'year':
        out.year = Number(p.value);
        break;
      case 'month':
        out.month = Number(p.value);
        break;
      case 'day':
        out.day = Number(p.value);
        break;
      case 'hour':
        out.hour = Number(p.value);
        break;
      case 'minute':
        out.minute = Number(p.value);
        break;
      case 'second':
        out.second = Number(p.value);
        break;
    }
  }
  return out;
}

/** Days since 1970-01-01 of the local calendar date of an instant. */
export function civilDayNumber(atMs: number, tz: string): number {
  const p = zonedParts(atMs, tz);
  return Math.floor(Date.UTC(p.year, p.month - 1, p.day) / MS_PER_DAY);
}

/** The calendar date of a civil-day number. */
export function civilDate(day: number): { year: number; month: number; day: number } {
  const d = new Date(day * MS_PER_DAY);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

/** UTC offset of a time zone at an instant, in whole minutes (local = utc + offset). */
export function offsetMinutes(atMs: number, tz: string): number {
  const p = zonedParts(atMs, tz);
  const wall = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  const whole = atMs - (((atMs % 1000) + 1000) % 1000);
  return Math.round((wall - whole) / MS_PER_MINUTE);
}

/**
 * The instant at which a local wall time occurs. In a DST gap (the time does not exist),
 * returns the first instant after the gap. When the time occurs twice, returns the earlier one.
 */
export function localToUtc(tz: string, y: number, m: number, d: number, hh: number, mm: number): number {
  const wall = Date.UTC(y, m - 1, d, hh, mm);
  const before = offsetMinutes(wall - MS_PER_DAY, tz);
  const after = offsetMinutes(wall + MS_PER_DAY, tz);
  const valid: number[] = [];
  for (const o of before === after ? [before] : [before, after]) {
    const t = wall - o * MS_PER_MINUTE;
    if (offsetMinutes(t, tz) === o) valid.push(t);
  }
  if (valid.length > 0) return Math.min(...valid);

  // Gap: the transition lies between the two candidate instants. Binary search it to the minute.
  let lo = wall - Math.max(before, after) * MS_PER_MINUTE; // still on the old offset
  let hi = wall - Math.min(before, after) * MS_PER_MINUTE; // already on the new offset
  const oldOffset = offsetMinutes(lo, tz);
  while (hi - lo > MS_PER_MINUTE) {
    const mid = lo + Math.floor((hi - lo) / 2 / MS_PER_MINUTE) * MS_PER_MINUTE;
    if (offsetMinutes(mid, tz) === oldOffset) lo = mid;
    else hi = mid;
  }
  return hi;
}

export function isValidTimeZone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || tz.length === 0) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Parses "HH:MM" (24-hour) into minutes after midnight, or null when invalid. */
export function parseHHMM(s: string): number | null {
  if (!HHMM.test(s)) return null;
  return Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
}

/** Formats minutes after midnight as "HH:MM". */
export function formatHHMM(minuteOfDay: number): string {
  const h = Math.floor(minuteOfDay / 60);
  const m = minuteOfDay % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** True when the minute of day is inside quiet hours. Wraps past midnight when start > end. */
export function inQuietHours(minuteOfDay: number, quiet: QuietHours): boolean {
  const start = parseHHMM(quiet.start);
  const end = parseHHMM(quiet.end);
  if (start === null || end === null || start === end) return false;
  if (start < end) return minuteOfDay >= start && minuteOfDay < end;
  return minuteOfDay >= start || minuteOfDay < end;
}

/** The local minute of day the reminder fires at: the reminder, or quiet end if the reminder is inside quiet hours. */
export function effectiveReminderMinute(reminder: string, quiet: QuietHours | null): number {
  const r = parseHHMM(reminder);
  if (r === null) throw new RangeError(`Invalid reminder time: ${reminder}`);
  if (quiet && inQuietHours(r, quiet)) {
    const end = parseHHMM(quiet.end);
    if (end !== null) return end;
  }
  return r;
}

/**
 * The next reminder instant strictly after now: the effective reminder time today in tz,
 * otherwise tomorrow.
 */
export function nextReminderAt(nowMs: number, reminder: string, tz: string, quiet: QuietHours | null): number {
  const target = effectiveReminderMinute(reminder, quiet);
  const hh = Math.floor(target / 60);
  const mm = target % 60;
  const today = civilDayNumber(nowMs, tz);
  for (const day of [today, today + 1, today + 2]) {
    const date = civilDate(day);
    const at = localToUtc(tz, date.year, date.month, date.day, hh, mm);
    if (at > nowMs) return at;
  }
  throw new Error('nextReminderAt: no candidate found');
}
