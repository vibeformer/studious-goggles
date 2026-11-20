import type { Fact, GameType } from '../content/schema';
import { mulberry32, pickIndex } from './rng';

/** Days until the next review at each stage. */
export const INTERVALS = [1, 3, 7, 14, 30] as const;
export const MAX_STAGE = INTERVALS.length - 1;
export const REVIEW_CAP = 6;

export interface FactState {
  factId: string;
  lessonId: string;
  /** 0..4, an index into INTERVALS. */
  stage: number;
  /** Civil-day number on which the fact is due. */
  dueDay: number;
  lastType: GameType;
  reviews: number;
  lapses: number;
  learnedDay: number;
}

/** A fact seen for the first time in a level: due tomorrow. */
export function learnFact(factId: string, lessonId: string, type: GameType, today: number): FactState {
  return { factId, lessonId, stage: 0, dueDay: today + INTERVALS[0], lastType: type, reviews: 0, lapses: 0, learnedDay: today };
}

export function reviewFact(s: FactState, correct: boolean, typeShown: GameType, today: number): FactState {
  if (correct) {
    const stage = Math.min(s.stage + 1, MAX_STAGE);
    return { ...s, stage, dueDay: today + INTERVALS[stage], lastType: typeShown, reviews: s.reviews + 1 };
  }
  return { ...s, stage: 0, dueDay: today + INTERVALS[0], lastType: typeShown, reviews: s.reviews + 1, lapses: s.lapses + 1 };
}

/** Every game type a fact can be shown in: recall always, plus its alternate representations. */
export function availableTypes(fact: Fact): GameType[] {
  const types: GameType[] = ['recall'];
  if (fact.timeline) types.push('timeline');
  if (fact.map) types.push('map');
  if (fact.connection) types.push('connections');
  return types;
}

/**
 * A review type different from the last one shown. The fact-check guarantees every fact has
 * an alternate representation; a recall-only fact (invalid content) falls back to recall.
 */
export function pickReviewType(fact: Fact, lastType: GameType, seed: number): GameType {
  const all = availableTypes(fact);
  const options = all.filter((t) => t !== lastType);
  if (options.length === 0) return all[0];
  return options[pickIndex(options.length, mulberry32(seed))];
}

/**
 * Facts due today or earlier: by dueDay ascending, then interest score descending, then factId.
 * `interestScore` rates how well a fact's lesson matches the user's interests (higher is better).
 */
export function dueFacts(
  states: readonly FactState[],
  today: number,
  interestScore: (s: FactState) => number,
  cap: number = REVIEW_CAP,
): FactState[] {
  return states
    .filter((s) => s.dueDay <= today)
    .map((s) => ({ s, score: interestScore(s) }))
    .sort((a, b) => a.s.dueDay - b.s.dueDay || b.score - a.score || (a.s.factId < b.s.factId ? -1 : a.s.factId > b.s.factId ? 1 : 0))
    .slice(0, Math.max(0, cap))
    .map(({ s }) => s);
}
