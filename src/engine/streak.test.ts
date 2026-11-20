import { describe, expect, it } from 'vitest';
import { localToUtc } from '../shared/time';
import { dayGap, daysAway, displayStreak, goalDoneToday, initialStreak, recordGoal, type StreakState } from './streak';

const NY = 'America/New_York';
const at = (d: number, hh = 9, tz = NY, m = 3) => localToUtc(tz, 2026, m, d, hh, 0);

function runDays(days: number[], tz = NY): StreakState {
  return days.reduce((s, d) => recordGoal(s, at(d, 9, tz), tz), initialStreak());
}

describe('streak', () => {
  it('starts at 1 with one freeze', () => {
    const s = recordGoal(initialStreak(), at(1), NY);
    expect(s).toMatchObject({ count: 1, best: 1, freezes: 1 });
  });

  it('ignores a second goal on the same day', () => {
    const s = recordGoal(initialStreak(), at(1, 9), NY);
    expect(recordGoal(s, at(1, 23), NY)).toBe(s);
  });

  it('counts consecutive days across the spring-forward night', () => {
    expect(runDays([6, 7, 8, 9]).count).toBe(4);
  });

  it('spends a freeze on one missed day and resets when freezes run out', () => {
    const s = runDays([1, 2, 4]);
    expect(s).toMatchObject({ count: 3, freezes: 0 });
    expect(recordGoal(s, at(6), NY)).toMatchObject({ count: 1, freezes: 0 });
  });

  it('earns a freeze every 7 days, up to 2', () => {
    expect(runDays([1, 2, 3, 4, 5, 6, 7]).freezes).toBe(2);
    expect(runDays(Array.from({ length: 14 }, (_, i) => i + 1)).freezes).toBe(2);
  });

  it('treats westward travel late at night as the same day', () => {
    // 23:00 in London, then 20:00 in New York (01:00 next day in London).
    const london = recordGoal(initialStreak(), localToUtc('Europe/London', 2026, 6, 1, 23, 0), 'Europe/London');
    const ny = localToUtc(NY, 2026, 6, 1, 20, 0);
    expect(dayGap(london.last!, ny, NY)).toBe(0);
    expect(goalDoneToday(london, ny, NY)).toBe(true);
  });

  it('shows 0 once the streak can no longer be saved', () => {
    const s = runDays([1, 2]);
    expect(displayStreak(s, at(3), NY)).toBe(2);
    expect(displayStreak(s, at(4), NY)).toBe(2); // one freeze covers day 3
    expect(displayStreak(s, at(5), NY)).toBe(0);
    expect(displayStreak(initialStreak(), at(5), NY)).toBe(0);
  });

  it('counts days away in the local calendar', () => {
    expect(daysAway(at(1, 23), at(2, 1), NY)).toBe(1);
    expect(daysAway(at(1, 1), at(1, 23), NY)).toBe(0);
  });
});
