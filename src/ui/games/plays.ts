/** The rounds of a level's play step, seeded by `levelId|factId + day` so a replay on the same day matches. */
import type { Lesson } from '../../content/schema';
import { seedFrom } from '../../engine/rng';
import { buildConnectionsRound, buildMapRound, buildRecallRound, buildTimelineRound, type Round } from '../../engine/rounds';

export function levelRounds(lesson: Lesson, day: number): Round[] {
  const facts = lesson.play.factIds.map((id) => lesson.facts.find((f) => f.id === id)).filter((f) => f !== undefined);
  switch (lesson.play.type) {
    case 'recall':
      return facts.map((f) => buildRecallRound(f, seedFrom(`${lesson.id}|${f.id}${day}`)));
    case 'map':
      return facts.map((f) => buildMapRound(f, seedFrom(`${lesson.id}|${f.id}${day}`)));
    case 'timeline':
      return [buildTimelineRound(facts, seedFrom(`${lesson.id}${day}`))];
    case 'connections':
      return [buildConnectionsRound(facts, seedFrom(`${lesson.id}${day}`))];
  }
}

export const GAME_LABEL = {
  recall: 'Quick questions',
  map: 'Map challenge',
  timeline: 'Timeline',
  connections: 'Connections',
} as const;
