import type { Fact, GameType, Interest } from '../content/schema';
import { seedFrom } from './rng';
import { REVIEW_CAP, dueFacts, pickReviewType, type FactState } from './srs';

/** The parts of a course the planner needs (works for course.json and the built pack). */
export interface CourseOutline {
  chapters: readonly {
    id: string;
    order: number;
    interests: readonly Interest[];
    levels: readonly { id: string; order: number }[];
  }[];
}

export interface FactIndexEntry {
  fact: Fact;
  lessonId: string;
  interests: readonly Interest[];
}
export type FactIndex = ReadonlyMap<string, FactIndexEntry>;

export interface PlannedReview {
  factId: string;
  lessonId: string;
  type: GameType;
}

export interface SessionPlan {
  day: number;
  reviews: PlannedReview[];
  newLevelId: string | null;
}

export interface DailyState {
  day: number;
  plannedReviews: string[];
  doneReviews: string[];
  levelsCompleted: string[];
  goalMet: boolean;
}

const score = (tags: readonly Interest[], interests: readonly Interest[]) => tags.filter((t) => interests.includes(t)).length;

/** Chapters by interest match descending, then course order. */
export function chapterOrder<C extends CourseOutline['chapters'][number]>(course: { chapters: readonly C[] }, interests: readonly Interest[]): C[] {
  return course.chapters
    .map((c) => ({ c, s: score(c.interests, interests) }))
    .sort((a, b) => b.s - a.s || a.c.order - b.c.order)
    .map(({ c }) => c);
}

/** The first incomplete level, walking chapters in chapterOrder and levels in order; null when all are done. */
export function nextLevel(course: CourseOutline, completed: ReadonlySet<string>, interests: readonly Interest[]): string | null {
  for (const chapter of chapterOrder(course, interests)) {
    const levels = chapter.levels.slice().sort((a, b) => a.order - b.order);
    const open = levels.find((l) => !completed.has(l.id));
    if (open) return open.id;
  }
  return null;
}

export function planSession(input: {
  course: CourseOutline;
  completed: ReadonlySet<string>;
  states: readonly FactState[];
  interests: readonly Interest[];
  today: number;
  factIndex: FactIndex;
}): SessionPlan {
  const { course, completed, states, interests, today, factIndex } = input;
  const known = states.filter((s) => factIndex.has(s.factId));
  const due = dueFacts(known, today, (s) => score(factIndex.get(s.factId)!.interests, interests), REVIEW_CAP);
  const reviews = due.map((s) => ({
    factId: s.factId,
    lessonId: s.lessonId,
    type: pickReviewType(factIndex.get(s.factId)!.fact, s.lastType, seedFrom(`${s.factId}${today}`)),
  }));
  return { day: today, reviews, newLevelId: nextLevel(course, completed, interests) };
}

export function startDaily(plan: SessionPlan): DailyState {
  return { day: plan.day, plannedReviews: plan.reviews.map((r) => r.factId), doneReviews: [], levelsCompleted: [], goalMet: false };
}

/**
 * Today's goal: at least one level completed today (any level, including from the bookshelf),
 * or no levels left, and every planned review done.
 */
export function isGoalMet(daily: DailyState, noLevelsLeft: boolean): boolean {
  const levelDone = daily.levelsCompleted.length > 0 || noLevelsLeft;
  return levelDone && daily.plannedReviews.every((id) => daily.doneReviews.includes(id));
}
