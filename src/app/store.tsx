/**
 * App state: the content packs plus on-device progress, with actions that wire the pure engines
 * (session planner, spaced repetition, streak) to IndexedDB. Time comes from an injected Clock.
 */
import { createContext, type ComponentChildren } from 'preact';
import { useContext, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { runtime } from '../config/runtime';
import type { GameType, Recommend } from '../content/schema';
import { seedFrom } from '../engine/rng';
import type { PerFact } from '../engine/rounds';
import { isGoalMet, nextLevel, planSession, startDaily, type DailyState, type PlannedReview } from '../engine/session';
import { learnFact, pickReviewType, reviewFact, type FactState } from '../engine/srs';
import { dayGap, initialStreak, recordGoal, type StreakState } from '../engine/streak';
import { systemClock, type Clock } from '../lib/clock';
import { createPushApi, type PushApi } from '../push/api';
import { updateKnocks } from '../push/client';
import { civilDayNumber } from '../shared/time';
import {
  defaultProfile,
  deleteAllData,
  deleteListItem,
  getAllFacts,
  getAllLevels,
  getDaily,
  getList,
  getListItem,
  getMeta,
  getProfile,
  getStreak,
  listKey,
  putDaily,
  putListItem,
  putProfile,
  writeProgress,
  type LevelRecord,
  type ListEntry,
  type Profile,
} from '../storage/db';
import { Button } from '../ui/components/Button';
import { fetchContent, type AppContent } from './content';

export interface StoreData {
  profile: Profile;
  streak: StreakState;
  levels: Record<string, LevelRecord>;
  facts: Record<string, FactState>;
  /** The daily state as stored; it may belong to an earlier day. */
  daily: DailyState | null;
  list: ListEntry[];
  lastActivityAt: number | null;
}

export interface TodayPlan {
  day: number;
  /** Reviews still to do today, each in a game type different from the last one shown. */
  reviews: PlannedReview[];
  /** The new level for today, or null when a level is already done today or none are left. */
  newLevelId: string | null;
  goalMet: boolean;
}

export interface GoalResult {
  /** True when this action completed today's goal. */
  goalMetNow: boolean;
  streak: StreakState;
  freezeUsed: boolean;
  milestone: boolean;
}

export interface Store {
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  content: AppContent | null;
  data: StoreData;
  clock: Clock;
  api: PushApi;
  today(): number;
  previewToday(): TodayPlan;
  startToday(): Promise<TodayPlan>;
  completeLevel(levelId: string, perFact: PerFact): Promise<GoalResult>;
  answerReview(factId: string, type: GameType, correct: boolean): Promise<GoalResult>;
  saveProfile(patch: Partial<Profile>): Promise<Profile>;
  deleteEverything(): Promise<void>;
  addToList(lessonId: string, rec: Recommend): Promise<string>;
  setListDone(key: string, done: boolean): Promise<void>;
  removeFromList(key: string): Promise<void>;
  reload(): Promise<void>;
}

const StoreContext = createContext<Store | null>(null);

function emptyData(tz: string): StoreData {
  return { profile: defaultProfile(tz), streak: initialStreak(), levels: {}, facts: {}, daily: null, list: [], lastActivityAt: null };
}

async function readAll(tz: string): Promise<StoreData> {
  const [profile, streak, levels, facts, daily, list, last] = await Promise.all([
    getProfile(),
    getStreak(),
    getAllLevels(),
    getAllFacts(),
    getDaily(),
    getList(),
    getMeta('lastActivityAt'),
  ]);
  return { profile: profile ?? defaultProfile(tz), streak, levels, facts, daily: daily ?? null, list, lastActivityAt: last ?? null };
}

/** Removes every `kk-*` localStorage key (the mock push record, UI preferences). */
export function clearKkStorage(): void {
  if (typeof localStorage === 'undefined') return;
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const k = localStorage.key(i);
    if (k?.startsWith('kk-')) localStorage.removeItem(k);
  }
}

const NO_GOAL = (streak: StreakState): GoalResult => ({ goalMetNow: false, streak, freezeUsed: false, milestone: false });

export function StoreProvider(props: {
  children: ComponentChildren;
  clock?: Clock;
  api?: PushApi;
  loadContent?: () => Promise<AppContent>;
}) {
  const clock = props.clock ?? systemClock;
  const [api] = useState<PushApi>(() => props.api ?? createPushApi(runtime.pushMode, runtime.pushApiUrl));
  const loadContent = props.loadContent ?? fetchContent;
  const [status, setStatus] = useState<Store['status']>('loading');
  const [error, setError] = useState<string | null>(null);
  const [content, setContent] = useState<AppContent | null>(null);
  const [data, setData] = useState<StoreData>(() => emptyData(clock.timeZone()));
  const dataRef = useRef(data);
  const contentRef = useRef<AppContent | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const commit = (next: StoreData) => {
    dataRef.current = next;
    setData(next);
  };

  /** Runs actions one at a time, so each sees the previous one's writes. */
  const serial = <T,>(fn: () => Promise<T>): Promise<T> => {
    const p = queue.current.then(fn);
    queue.current = p.catch(() => undefined);
    return p;
  };

  const load = async () => {
    setStatus('loading');
    setError(null);
    try {
      const tz = clock.timeZone();
      const [c, d] = await Promise.all([loadContent(), readAll(tz)]);
      // The device moved to another time zone: keep the reminder in local time there.
      if (d.profile.onboarded && d.profile.timeZone !== tz) {
        d.profile = { ...d.profile, timeZone: tz };
        await putProfile(d.profile);
        void updateKnocks(api, d.profile);
      }
      contentRef.current = c;
      setContent(c);
      commit(d);
      setStatus('ready');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStatus('error');
    }
  };

  useEffect(() => {
    void load();
    // Load once per provider.
  }, []);

  const store = useMemo<Store>(() => {
    const need = (): AppContent => {
      if (!contentRef.current) throw new Error('Content is not loaded yet');
      return contentRef.current;
    };
    const today = () => civilDayNumber(clock.now(), clock.timeZone());
    const completedSet = (levels: Record<string, LevelRecord>) => new Set(Object.keys(levels));

    const planFor = (d: StoreData, day: number): DailyState => {
      const c = need();
      if (d.daily && d.daily.day === day) return d.daily;
      return startDaily(
        planSession({
          course: c.course,
          completed: completedSet(d.levels),
          states: Object.values(d.facts),
          interests: d.profile.interests,
          today: day,
          factIndex: c.factIndex,
        }),
      );
    };

    const view = (d: StoreData, daily: DailyState): TodayPlan => {
      const c = need();
      const reviews = daily.plannedReviews
        .filter((id) => !daily.doneReviews.includes(id))
        .flatMap((id) => {
          const entry = c.factIndex.get(id);
          const state = d.facts[id];
          if (!entry || !state) return [];
          return [{ factId: id, lessonId: entry.lessonId, type: pickReviewType(entry.fact, state.lastType, seedFrom(`${id}${daily.day}`)) }];
        });
      const newLevelId = daily.levelsCompleted.length > 0 ? null : nextLevel(c.course, completedSet(d.levels), d.profile.interests);
      return { day: daily.day, reviews, newLevelId, goalMet: daily.goalMet };
    };

    const ensureDaily = async (day: number): Promise<DailyState> => {
      const d = dataRef.current;
      const daily = planFor(d, day);
      if (daily !== d.daily) {
        await putDaily(daily);
        commit({ ...d, daily });
      }
      return daily;
    };

    /** Records the streak when today's goal has just been met. */
    const settle = (d: StoreData, daily: DailyState, levels: Record<string, LevelRecord>, nowMs: number, tz: string) => {
      const c = need();
      const noLevelsLeft = nextLevel(c.course, completedSet(levels), d.profile.interests) === null;
      if (daily.goalMet || !isGoalMet(daily, noLevelsLeft)) return { daily, streak: d.streak, result: NO_GOAL(d.streak) };
      const before = d.streak;
      const streak = recordGoal(before, nowMs, tz);
      const gap = before.last ? dayGap(before.last, nowMs, tz) : 0;
      const advanced = streak.count === before.count + 1;
      const result: GoalResult = {
        goalMetNow: true,
        streak,
        freezeUsed: advanced && gap >= 2,
        milestone: streak.count !== before.count && (streak.count === 3 || streak.count % 7 === 0),
      };
      return { daily: { ...daily, goalMet: true }, streak, result };
    };

    return {
      status,
      error,
      content,
      data,
      clock,
      api,
      today,
      reload: load,

      previewToday: () => {
        const d = dataRef.current;
        return view(d, planFor(d, today()));
      },

      startToday: () =>
        serial(async () => {
          const daily = await ensureDaily(today());
          return view(dataRef.current, daily);
        }),

      completeLevel: (levelId, perFact) =>
        serial(async () => {
          const c = need();
          const lesson = c.lessons.get(levelId);
          if (!lesson) throw new Error(`Unknown level ${levelId}`);
          const nowMs = clock.now();
          const tz = clock.timeZone();
          const day = civilDayNumber(nowMs, tz);
          const daily0 = await ensureDaily(day);
          const d = dataRef.current;
          const results = Object.values(perFact);
          const record: LevelRecord = { completedAt: nowMs, day, correct: results.filter(Boolean).length, total: results.length };
          const levels = { ...d.levels, [levelId]: record };
          const learned = lesson.facts.filter((f) => !d.facts[f.id]).map((f) => learnFact(f.id, lesson.id, lesson.play.type, day));
          const facts = { ...d.facts };
          for (const f of learned) facts[f.factId] = f;
          const daily1 = daily0.levelsCompleted.includes(levelId) ? daily0 : { ...daily0, levelsCompleted: [...daily0.levelsCompleted, levelId] };
          const { daily, streak, result } = settle(d, daily1, levels, nowMs, tz);
          await writeProgress({ levels: { [levelId]: record }, facts: learned, daily, streak, lastActivityAt: nowMs });
          commit({ ...d, levels, facts, daily, streak, lastActivityAt: nowMs });
          return result;
        }),

      answerReview: (factId, type, correct) =>
        serial(async () => {
          const nowMs = clock.now();
          const tz = clock.timeZone();
          const day = civilDayNumber(nowMs, tz);
          const daily0 = await ensureDaily(day);
          const d = dataRef.current;
          const state = d.facts[factId];
          if (!state) return NO_GOAL(d.streak);
          const next = reviewFact(state, correct, type, day);
          const daily1 = daily0.doneReviews.includes(factId) ? daily0 : { ...daily0, doneReviews: [...daily0.doneReviews, factId] };
          const { daily, streak, result } = settle(d, daily1, d.levels, nowMs, tz);
          await writeProgress({ facts: [next], daily, streak, lastActivityAt: nowMs });
          commit({ ...d, facts: { ...d.facts, [factId]: next }, daily, streak, lastActivityAt: nowMs });
          return result;
        }),

      saveProfile: (patch) =>
        serial(async () => {
          const d = dataRef.current;
          const profile = { ...d.profile, ...patch };
          await putProfile(profile);
          commit({ ...d, profile });
          return profile;
        }),

      deleteEverything: () =>
        serial(async () => {
          await deleteAllData();
          clearKkStorage();
          commit(emptyData(clock.timeZone()));
        }),

      addToList: (lessonId, rec) =>
        serial(async () => {
          const key = listKey(lessonId, rec.title);
          if (!(await getListItem(key))) await putListItem({ title: rec.title, kind: rec.kind, lessonId, addedAt: clock.now(), doneAt: null });
          commit({ ...dataRef.current, list: await getList() });
          return key;
        }),

      setListDone: (key, done) =>
        serial(async () => {
          const item = await getListItem(key);
          if (!item) return;
          await putListItem({ ...item, doneAt: done ? clock.now() : null });
          commit({ ...dataRef.current, list: await getList() });
        }),

      removeFromList: (key) =>
        serial(async () => {
          await deleteListItem(key);
          commit({ ...dataRef.current, list: await getList() });
        }),
    };
    // Actions read refs; the value changes when the visible state does.
  }, [status, error, content, data]);

  return <StoreContext.Provider value={store}>{props.children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const s = useContext(StoreContext);
  if (!s) throw new Error('useStore needs a StoreProvider');
  return s;
}

/** The loaded content; only use below a StoreGate. */
export function useContent(): AppContent {
  const c = useStore().content;
  if (!c) throw new Error('useContent needs loaded content (wrap in StoreGate)');
  return c;
}

/** Shows a loading or error state until the content and progress are ready. */
export function StoreGate(props: { children: ComponentChildren }) {
  const s = useStore();
  if (s.status === 'loading') {
    return (
      <p class="loading" role="status">
        Opening the encyclopedia…
      </p>
    );
  }
  if (s.status === 'error') {
    return (
      <div class="panel" role="alert">
        <h1>The volumes are stuck on the shelf</h1>
        <p>We couldn't open the lessons. Check your connection and try again. ({s.error})</p>
        <Button onClick={() => void s.reload()}>Try again</Button>
      </div>
    );
  }
  return <>{props.children}</>;
}
