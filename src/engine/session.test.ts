import { describe, expect, it } from 'vitest';
import type { Fact } from '../content/schema';
import { chapterOrder, isGoalMet, nextLevel, planSession, startDaily, type CourseOutline, type FactIndex } from './session';
import { learnFact } from './srs';

const course: CourseOutline = {
  chapters: [
    { id: 'maps', order: 1, interests: ['geography'], levels: [{ id: 'maps-02', order: 2 }, { id: 'maps-01', order: 1 }] },
    { id: 'history', order: 2, interests: ['history', 'culture'], levels: [{ id: 'history-01', order: 1 }] },
    { id: 'internet', order: 3, interests: ['technology'], levels: [{ id: 'internet-01', order: 1 }] },
  ],
};

const fact = (id: string): Fact => ({
  id,
  claimIds: ['c'],
  recall: { question: 'q', answer: 'a', options: ['a', 'b', 'c'] },
  map: { prompt: 'p', featureId: '1', candidates: ['1', '2', '3'] },
});

describe('chapterOrder and nextLevel', () => {
  it('puts interest matches first, then course order', () => {
    expect(chapterOrder(course, ['technology']).map((c) => c.id)).toEqual(['internet', 'maps', 'history']);
    expect(chapterOrder(course, ['culture', 'history', 'technology']).map((c) => c.id)).toEqual(['history', 'internet', 'maps']);
    expect(chapterOrder(course, []).map((c) => c.id)).toEqual(['maps', 'history', 'internet']);
  });

  it('returns the first incomplete level in level order, or null', () => {
    expect(nextLevel(course, new Set(), [])).toBe('maps-01');
    expect(nextLevel(course, new Set(['maps-01']), [])).toBe('maps-02');
    expect(nextLevel(course, new Set(), ['technology'])).toBe('internet-01');
    expect(nextLevel(course, new Set(['maps-01', 'maps-02', 'history-01', 'internet-01']), [])).toBeNull();
  });
});

describe('planSession', () => {
  const ids = Array.from({ length: 9 }, (_, i) => `maps-01-f${i + 1}`);
  const factIndex: FactIndex = new Map(ids.map((id) => [id, { fact: fact(id), lessonId: 'maps-01', interests: ['geography'] }]));

  it('caps reviews at 6 and picks a different game type than last time', () => {
    const states = ids.map((id) => learnFact(id, 'maps-01', 'map', 100));
    const plan = planSession({ course, completed: new Set(['maps-01']), states, interests: [], today: 101, factIndex });
    expect(plan.reviews).toHaveLength(6);
    expect(plan.reviews.every((r) => r.type === 'recall')).toBe(true);
    expect(plan.newLevelId).toBe('maps-02');
    expect(plan.day).toBe(101);
  });

  it('skips facts that are not due or no longer in the content', () => {
    const states = [learnFact(ids[0], 'maps-01', 'map', 100), learnFact('gone-f1', 'gone', 'map', 90)];
    expect(planSession({ course, completed: new Set(), states, interests: [], today: 100, factIndex }).reviews).toEqual([]);
    expect(planSession({ course, completed: new Set(), states, interests: [], today: 101, factIndex }).reviews.map((r) => r.factId)).toEqual([ids[0]]);
  });
});

describe('isGoalMet', () => {
  const plan = { day: 5, reviews: [{ factId: 'a', lessonId: 'l', type: 'recall' as const }], newLevelId: 'maps-01' };

  it('needs a level today (or none left) and every planned review', () => {
    const d = startDaily(plan);
    expect(isGoalMet(d, false)).toBe(false);
    expect(isGoalMet({ ...d, levelsCompleted: ['maps-01'] }, false)).toBe(false);
    expect(isGoalMet({ ...d, levelsCompleted: ['history-01'], doneReviews: ['a'] }, false)).toBe(true);
    expect(isGoalMet({ ...d, doneReviews: ['a'] }, true)).toBe(true);
    expect(isGoalMet({ ...d, doneReviews: ['a'] }, false)).toBe(false);
  });
});
