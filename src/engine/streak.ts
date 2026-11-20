import { civilDayNumber } from '../shared/time';

export const MAX_FREEZES = 2;
export const START_FREEZES = 1;
/** A freeze is earned each time the streak reaches a multiple of this many days. */
export const FREEZE_EVERY = 7;

export interface StreakState {
  count: number;
  best: number;
  freezes: number;
  last: { at: number; tz: string } | null;
}

export function initialStreak(): StreakState {
  return { count: 0, best: 0, freezes: START_FREEZES, last: null };
}

/**
 * Civil days between the last goal and now. The minimum over the last zone and the
 * current zone, so travel can never make a day vanish, and westward travel counts as the same day.
 */
export function dayGap(last: { at: number; tz: string }, nowMs: number, tzNow: string): number {
  const inLast = civilDayNumber(nowMs, last.tz) - civilDayNumber(last.at, last.tz);
  const inNow = civilDayNumber(nowMs, tzNow) - civilDayNumber(last.at, tzNow);
  return Math.min(inLast, inNow);
}

/** Records today's goal. Returns the same object when the goal was already recorded today. */
export function recordGoal(state: StreakState, nowMs: number, tz: string): StreakState {
  let count: number;
  let freezes = state.freezes;
  if (state.last === null) {
    count = 1;
  } else {
    const gap = dayGap(state.last, nowMs, tz);
    if (gap <= 0) return state;
    if (gap === 1) {
      count = state.count + 1;
    } else {
      const missed = gap - 1;
      if (freezes >= missed) {
        freezes -= missed;
        count = state.count + 1;
      } else {
        count = 1;
      }
    }
  }
  if (count % FREEZE_EVERY === 0) freezes = Math.min(freezes + 1, MAX_FREEZES);
  return { count, best: Math.max(state.best, count), freezes, last: { at: nowMs, tz } };
}

/** The streak to show now: the count while it can still be continued today, otherwise 0. */
export function displayStreak(state: StreakState, nowMs: number, tz: string): number {
  if (state.last === null) return 0;
  const gap = dayGap(state.last, nowMs, tz);
  return gap <= 1 || state.freezes >= gap - 1 ? state.count : 0;
}

export function goalDoneToday(state: StreakState, nowMs: number, tz: string): boolean {
  return state.last !== null && dayGap(state.last, nowMs, tz) <= 0;
}

/** Civil days since the last activity in tz (0 = today). */
export function daysAway(lastActivityAt: number, nowMs: number, tz: string): number {
  return civilDayNumber(nowMs, tz) - civilDayNumber(lastActivityAt, tz);
}
