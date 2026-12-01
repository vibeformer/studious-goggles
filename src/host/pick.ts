import { brand } from '../config/brand';
import { mulberry32, pickIndex } from '../engine/rng';
import { linesFor, type HostLine, type LineCategory } from './lines';

export type KnockTier = 'day1' | 'day2' | 'day3' | 'day7' | 'day30';
export type KnockKind = 'daily' | 'knock';

/** Lines used this recently are skipped when there is an alternative. */
export const RECENT_WINDOW = 5;
const FALLBACK_LEVEL = "today's volume";

export function knockTier(daysAway: number): KnockTier {
  if (daysAway <= 1) return 'day1';
  if (daysAway === 2) return 'day2';
  if (daysAway < 7) return 'day3';
  if (daysAway < 30) return 'day7';
  return 'day30';
}

/** Deterministic for a seed; avoids the last RECENT_WINDOW line ids when possible. */
export function pickLine(category: LineCategory, seed: number, recentIds: readonly string[] = []): HostLine {
  const all = linesFor(category);
  if (all.length === 0) throw new Error(`No host lines for ${category}`);
  const recent = new Set(recentIds.slice(-RECENT_WINDOW));
  const fresh = all.filter((l) => !recent.has(l.id));
  const pool = fresh.length > 0 ? fresh : all;
  return pool[pickIndex(pool.length, mulberry32(seed))];
}

export function fillLine(text: string, vars: { level?: string | null } = {}): string {
  return text.replaceAll('{host}', brand.hostName).replaceAll('{level}', vars.level || FALLBACK_LEVEL);
}

export interface Knock {
  title: string;
  body: string;
  lineId: string;
}

/**
 * The notification text for a knock. 'knock' is the on-demand "Hear a knock now";
 * 'daily' picks the done-today line or the tier for how long the user has been away.
 * With a teaser (the next level's question), the host line becomes the title and the question the body.
 */
export function composeKnock(input: {
  daysAway: number;
  goalDoneToday: boolean;
  nextLevelTitle: string | null;
  teaser?: string | null;
  seed: number;
  recent: readonly string[];
  kind: KnockKind;
}): Knock {
  const category: LineCategory =
    input.kind === 'knock' ? 'knockNow' : input.goalDoneToday ? 'knock.doneToday' : `knock.${knockTier(input.daysAway)}`;
  const line = pickLine(category, input.seed, input.recent);
  const text = fillLine(line.text, { level: input.nextLevelTitle });
  if (input.teaser) return { title: `${brand.hostName}: ${text}`, body: input.teaser, lineId: line.id };
  return { title: `${brand.hostName} is at your door`, body: text, lineId: line.id };
}
