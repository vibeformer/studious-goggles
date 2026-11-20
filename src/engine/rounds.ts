/**
 * Pure quiz-round builders and graders. A round is plain data for a game component;
 * graders return per-fact results, so a review changes only its subject fact's SRS state.
 */
import type { Fact, GameType } from '../content/schema';
import { isAcceptable } from './answer';
import { mulberry32, shuffle, type Rng } from './rng';

/** factId -> answered correctly. */
export type PerFact = Record<string, boolean>;

export interface RecallRound {
  type: 'recall';
  factId: string;
  question: string;
  /** 'fill' when the content gives acceptable answers, otherwise multiple choice. */
  mode: 'choice' | 'fill';
  options: string[];
  answer: string;
  acceptable: string[];
}

export interface TimelineRound {
  type: 'timeline';
  items: { factId: string; event: string; year: number; yearLabel?: string }[];
  /** factIds sorted by year ascending (ties by factId). */
  solution: string[];
}

export interface ConnectionsRound {
  type: 'connections';
  groups: string[];
  items: { factId: string; item: string }[];
  /** factId -> group. */
  solution: Record<string, string>;
}

/** [minX, minY, width, height] in map coordinates. */
export type ViewBox = [number, number, number, number];
/** [x0, y0, x1, y1] in map coordinates. */
export type BBox = readonly [number, number, number, number];

export interface MapRound {
  type: 'map';
  factId: string;
  prompt: string;
  target: string;
  candidates: string[];
  viewBox: ViewBox | null;
}

export type Round = RecallRound | TimelineRound | ConnectionsRound | MapRound;

export interface ReviewRound {
  subjectFactId: string;
  type: GameType;
  round: Round;
}

const rngFor = (seed: number): Rng => mulberry32(seed);

export function buildRecallRound(fact: Fact, seed: number): RecallRound {
  const { recall } = fact;
  return {
    type: 'recall',
    factId: fact.id,
    question: recall.question,
    mode: recall.acceptable ? 'fill' : 'choice',
    options: shuffle(recall.options, rngFor(seed)),
    answer: recall.answer,
    acceptable: recall.acceptable ?? [],
  };
}

export function buildTimelineRound(facts: readonly Fact[], seed: number): TimelineRound {
  const withYear = facts.filter((f) => f.timeline);
  const items = withYear.map((f) => {
    const t = f.timeline!;
    return { factId: f.id, event: t.event, year: t.year, ...(t.yearLabel ? { yearLabel: t.yearLabel } : {}) };
  });
  const solution = items
    .slice()
    .sort((a, b) => a.year - b.year || (a.factId < b.factId ? -1 : a.factId > b.factId ? 1 : 0))
    .map((i) => i.factId);
  return { type: 'timeline', items: shuffle(items, rngFor(seed)), solution };
}

export function buildConnectionsRound(facts: readonly Fact[], seed: number): ConnectionsRound {
  const rng = rngFor(seed);
  const linked = facts.filter((f) => f.connection);
  const solution: Record<string, string> = {};
  for (const f of linked) solution[f.id] = f.connection!.group;
  const groups = shuffle([...new Set(linked.map((f) => f.connection!.group))], rng);
  const items = shuffle(
    linked.map((f) => ({ factId: f.id, item: f.connection!.item })),
    rng,
  );
  return { type: 'connections', groups, items, solution };
}

/** The candidates' union bbox, grown by 40% (20% on each side). */
export function paddedViewBox(boxes: readonly BBox[]): ViewBox | null {
  if (boxes.length === 0) return null;
  const x0 = Math.min(...boxes.map((b) => b[0]));
  const y0 = Math.min(...boxes.map((b) => b[1]));
  const x1 = Math.max(...boxes.map((b) => b[2]));
  const y1 = Math.max(...boxes.map((b) => b[3]));
  const w = Math.max(x1 - x0, 1);
  const h = Math.max(y1 - y0, 1);
  return [x0 - w * 0.2, y0 - h * 0.2, w * 1.4, h * 1.4];
}

export function buildMapRound(fact: Fact, seed: number, bboxes?: Readonly<Record<string, BBox>>): MapRound {
  const map = fact.map;
  if (!map) throw new Error(`Fact ${fact.id} has no map representation`);
  const candidates = shuffle([...new Set([map.featureId, ...map.candidates])], rngFor(seed));
  const boxes = bboxes ? candidates.map((c) => bboxes[c]).filter((b): b is BBox => b !== undefined) : [];
  return { type: 'map', factId: fact.id, prompt: map.prompt, target: map.featureId, candidates, viewBox: paddedViewBox(boxes) };
}

/**
 * A review round for one due fact in the requested type.
 * timeline: the fact plus up to 3 other timeline facts from its lesson.
 * connections: the fact's group plus one other group from its lesson.
 * map / recall: a single question.
 */
export function buildReviewRound(
  fact: Fact,
  lessonFacts: readonly Fact[],
  type: GameType,
  seed: number,
  bboxes?: Readonly<Record<string, BBox>>,
): ReviewRound {
  const rng = rngFor(seed);
  const others = lessonFacts.filter((f) => f.id !== fact.id);
  let round: Round;
  switch (type) {
    case 'recall':
      round = buildRecallRound(fact, seed);
      break;
    case 'map':
      round = buildMapRound(fact, seed, bboxes);
      break;
    case 'timeline': {
      if (!fact.timeline) throw new Error(`Fact ${fact.id} has no timeline representation`);
      const years = new Set([fact.timeline.year]);
      const extra: Fact[] = [];
      for (const f of shuffle(others.filter((o) => o.timeline), rng)) {
        if (extra.length === 3) break;
        if (years.has(f.timeline!.year)) continue;
        years.add(f.timeline!.year);
        extra.push(f);
      }
      round = buildTimelineRound([fact, ...extra], seed);
      break;
    }
    case 'connections': {
      if (!fact.connection) throw new Error(`Fact ${fact.id} has no connections representation`);
      const group = fact.connection.group;
      const sameGroup = others.filter((o) => o.connection?.group === group);
      const otherGroups = [...new Set(others.filter((o) => o.connection && o.connection.group !== group).map((o) => o.connection!.group))];
      const second = otherGroups.length > 0 ? shuffle(otherGroups, rng)[0] : null;
      const secondFacts = second === null ? [] : others.filter((o) => o.connection?.group === second);
      round = buildConnectionsRound([fact, ...sameGroup, ...secondFacts], seed);
      break;
    }
  }
  return { subjectFactId: fact.id, type, round };
}

export function gradeRecall(round: RecallRound, input: string): PerFact {
  const ok = round.mode === 'fill' ? isAcceptable(input, round) : input === round.answer;
  return { [round.factId]: ok };
}

/** Each fact is correct when it sits at its solution position. */
export function gradeTimeline(round: TimelineRound, order: readonly string[]): PerFact {
  const out: PerFact = {};
  round.solution.forEach((id, i) => (out[id] = order[i] === id));
  return out;
}

/** Each fact is correct when its item was placed in its own group. */
export function gradeConnections(round: ConnectionsRound, placement: Readonly<Record<string, string>>): PerFact {
  const out: PerFact = {};
  for (const [id, group] of Object.entries(round.solution)) out[id] = placement[id] === group;
  return out;
}

export function gradeMap(round: MapRound, featureId: string): PerFact {
  return { [round.factId]: featureId === round.target };
}
