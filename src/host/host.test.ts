import { describe, expect, it } from 'vitest';
import { brand } from '../config/brand';
import { IP_TERMS, TONE_TERMS } from '../content/guard-terms';
import { LINES, LINE_CATEGORIES, MIN_LINES, linesFor } from './lines';
import { composeKnock, fillLine, knockTier, pickLine } from './pick';

describe('host line bank', () => {
  it('meets every category minimum and has at least 180 lines', () => {
    for (const c of LINE_CATEGORIES) expect(linesFor(c).length, c).toBeGreaterThanOrEqual(MIN_LINES[c]);
    expect(LINES.length).toBeGreaterThanOrEqual(180);
  });

  it('has unique ids and unique texts', () => {
    expect(new Set(LINES.map((l) => l.id)).size).toBe(LINES.length);
    expect(new Set(LINES.map((l) => l.text)).size).toBe(LINES.length);
  });

  it('uses only the {host} and {level} placeholders', () => {
    for (const l of LINES) {
      for (const m of l.text.matchAll(/\{[^}]*\}/g)) expect(['{host}', '{level}'], l.id).toContain(m[0]);
      expect(fillLine(l.text, { level: 'Reading a World Map' })).not.toMatch(/[{}]/);
    }
  });

  it('keeps every line at 140 characters or fewer', () => {
    for (const l of LINES) {
      expect(l.text.length, l.id).toBeLessThanOrEqual(140);
      expect(fillLine(l.text).length, l.id).toBeLessThanOrEqual(140);
    }
  });

  it('never shames the user, promises intelligence, or names third-party marks', () => {
    for (const l of LINES) {
      expect(TONE_TERMS.test(l.text), `${l.id}: ${l.text}`).toBe(false);
      for (const re of IP_TERMS) expect(re.test(l.text), `${l.id}: ${l.text}`).toBe(false);
    }
  });
});

describe('pickLine', () => {
  it('is deterministic for a seed', () => {
    for (let seed = 0; seed < 50; seed++) expect(pickLine('correct', seed).id).toBe(pickLine('correct', seed).id);
  });

  it('avoids the last 5 lines used', () => {
    const all = linesFor('knock.doneToday').map((l) => l.id);
    const recent = all.slice(0, 5);
    for (let seed = 0; seed < 50; seed++) expect(recent).not.toContain(pickLine('knock.doneToday', seed, recent).id);
    // Only the last 5 entries count.
    const older = [all[5], ...recent];
    for (let seed = 0; seed < 50; seed++) expect(pickLine('knock.doneToday', seed, older).id).toBe(all[5]);
  });

  it('falls back to the whole category when every line is recent', () => {
    const all = linesFor('knockNow').map((l) => l.id);
    expect(all).toContain(pickLine('knockNow', 3, all).id);
  });
});

describe('knocks', () => {
  it('maps days away to tiers', () => {
    expect([0, 1, 2, 3, 6, 7, 29, 30, 400].map(knockTier)).toEqual(['day1', 'day1', 'day2', 'day3', 'day3', 'day7', 'day7', 'day30', 'day30']);
  });

  it('composes a knock from the right category', () => {
    const base = { daysAway: 8, goalDoneToday: false, nextLevelTitle: 'Reading a World Map', seed: 7, recent: [] as string[] };
    const daily = composeKnock({ ...base, kind: 'daily' });
    expect(daily.title).toBe(`${brand.hostName} is at your door`);
    expect(daily.lineId).toMatch(/^knock\.day7-\d+$/);
    expect(daily.body).not.toMatch(/[{}]/);
    expect(composeKnock({ ...base, goalDoneToday: true, kind: 'daily' }).lineId).toMatch(/^knock\.doneToday-/);
    expect(composeKnock({ ...base, kind: 'knock' }).lineId).toMatch(/^knockNow-/);
    expect(composeKnock({ ...base, daysAway: 45, kind: 'daily' }).lineId).toMatch(/^knock\.day30-/);
  });
});
