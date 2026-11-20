import { describe, expect, it } from 'vitest';
import {
  civilDayNumber,
  effectiveReminderMinute,
  inQuietHours,
  isValidTimeZone,
  localToUtc,
  nextReminderAt,
  parseHHMM,
  zonedParts,
} from './time';

const utc = (y: number, m: number, d: number, hh = 0, mm = 0) => Date.UTC(y, m - 1, d, hh, mm);

describe('civilDayNumber', () => {
  it('counts days since the epoch in the local calendar', () => {
    expect(civilDayNumber(utc(1970, 1, 1), 'UTC')).toBe(0);
    expect(civilDayNumber(utc(1970, 1, 2, 3), 'UTC')).toBe(1);
    // 2026-01-01 03:00 UTC is still 2025-12-31 in New York.
    expect(civilDayNumber(utc(2026, 1, 1, 3), 'America/New_York')).toBe(civilDayNumber(utc(2025, 12, 31), 'UTC'));
    // ...and already 2026-01-01 08:45 in Kathmandu.
    expect(civilDayNumber(utc(2026, 1, 1, 3), 'Asia/Kathmandu')).toBe(civilDayNumber(utc(2026, 1, 1), 'UTC'));
  });
});

describe('localToUtc around the 2026 DST changes', () => {
  it('resolves a US spring-forward gap time to the first instant after the gap', () => {
    // 2026-03-08: 02:00 EST jumps to 03:00 EDT at 07:00 UTC.
    expect(localToUtc('America/New_York', 2026, 3, 8, 2, 30)).toBe(utc(2026, 3, 8, 7));
    expect(zonedParts(localToUtc('America/New_York', 2026, 3, 8, 2, 30), 'America/New_York')).toMatchObject({ hour: 3, minute: 0 });
  });

  it('resolves a US fall-back repeated time to the earlier instant', () => {
    // 2026-11-01: 01:30 happens at 05:30 UTC (EDT) and again at 06:30 UTC (EST).
    expect(localToUtc('America/New_York', 2026, 11, 1, 1, 30)).toBe(utc(2026, 11, 1, 5, 30));
  });

  it('handles the EU changes on 2026-03-29 and 2026-10-25', () => {
    expect(localToUtc('Europe/Berlin', 2026, 3, 29, 2, 30)).toBe(utc(2026, 3, 29, 1));
    expect(localToUtc('Europe/London', 2026, 3, 29, 1, 30)).toBe(utc(2026, 3, 29, 1));
    expect(localToUtc('Europe/Berlin', 2026, 10, 25, 2, 30)).toBe(utc(2026, 10, 25, 0, 30));
    expect(localToUtc('Europe/London', 2026, 10, 25, 1, 30)).toBe(utc(2026, 10, 25, 0, 30));
  });

  it('handles the 30-minute Lord Howe shift', () => {
    // 2026-10-04: 02:00 (+10:30) jumps to 02:30 (+11:00) at 15:30 UTC on 10-03.
    expect(localToUtc('Australia/Lord_Howe', 2026, 10, 4, 2, 15)).toBe(utc(2026, 10, 3, 15, 30));
  });

  it('round-trips ordinary times', () => {
    expect(localToUtc('Asia/Kolkata', 2026, 6, 1, 8, 30)).toBe(utc(2026, 6, 1, 3, 0));
    expect(localToUtc('America/St_Johns', 2026, 7, 1, 9, 0)).toBe(utc(2026, 7, 1, 11, 30));
  });
});

describe('parseHHMM and quiet hours', () => {
  it('parses valid 24-hour times only', () => {
    expect(parseHHMM('00:00')).toBe(0);
    expect(parseHHMM('08:30')).toBe(510);
    expect(parseHHMM('23:59')).toBe(1439);
    for (const bad of ['24:00', '8:30', '08:60', '0830', ' 08:30', '']) expect(parseHHMM(bad)).toBeNull();
  });

  it('wraps past midnight and treats start == end as no quiet hours', () => {
    const night = { start: '21:00', end: '08:00' };
    expect(inQuietHours(parseHHMM('22:00')!, night)).toBe(true);
    expect(inQuietHours(parseHHMM('07:59')!, night)).toBe(true);
    expect(inQuietHours(parseHHMM('08:00')!, night)).toBe(false);
    expect(inQuietHours(parseHHMM('12:00')!, { start: '12:00', end: '13:00' })).toBe(true);
    expect(inQuietHours(parseHHMM('12:00')!, { start: '09:00', end: '09:00' })).toBe(false);
  });

  it('moves a reminder inside quiet hours to quiet end', () => {
    expect(effectiveReminderMinute('22:00', { start: '21:00', end: '08:00' })).toBe(480);
    expect(effectiveReminderMinute('09:15', { start: '21:00', end: '08:00' })).toBe(555);
  });
});

describe('isValidTimeZone', () => {
  it('accepts IANA names and rejects junk', () => {
    expect(isValidTimeZone('Europe/Berlin')).toBe(true);
    expect(isValidTimeZone('Not/AZone')).toBe(false);
    expect(isValidTimeZone('')).toBe(false);
    expect(isValidTimeZone(42)).toBe(false);
  });
});

describe('nextReminderAt', () => {
  it('lands on the reminder time across the US spring-forward night', () => {
    // Saturday 2026-03-07 12:00 EST; the next 08:30 is Sunday 08:30 EDT = 12:30 UTC.
    expect(nextReminderAt(utc(2026, 3, 7, 17), '08:30', 'America/New_York', null)).toBe(utc(2026, 3, 8, 12, 30));
  });

  it('lands on the reminder time across the EU fall-back night', () => {
    // Saturday 2026-10-24 20:00 CEST; Sunday 08:30 CET = 07:30 UTC.
    expect(nextReminderAt(utc(2026, 10, 24, 18), '08:30', 'Europe/Berlin', null)).toBe(utc(2026, 10, 25, 7, 30));
  });

  it('uses today when the time is still ahead, and quiet end when the reminder is quiet', () => {
    expect(nextReminderAt(utc(2026, 6, 1, 5), '08:30', 'UTC', null)).toBe(utc(2026, 6, 1, 8, 30));
    expect(nextReminderAt(utc(2026, 6, 1, 8, 30), '08:30', 'UTC', null)).toBe(utc(2026, 6, 2, 8, 30));
    expect(nextReminderAt(utc(2026, 6, 1, 12), '22:00', 'UTC', { start: '21:00', end: '08:00' })).toBe(utc(2026, 6, 2, 8));
  });
});
