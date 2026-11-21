/** The only place the app reads the wall clock and the device time zone. Engines get time passed in. */

export interface Clock {
  now(): number;
  timeZone(): string;
}

export function now(): number {
  return Date.now();
}

export function currentTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export const systemClock: Clock = { now, timeZone: currentTimeZone };
