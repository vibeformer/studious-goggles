/**
 * On-device progress in IndexedDB (`kk-v1`), shared by the app and the service worker.
 * Nothing in here is ever uploaded. Uses only APIs available in windows and workers.
 */
import { deleteDB, openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Interest, RecommendKind } from '../content/schema';
import type { DailyState } from '../engine/session';
import type { FactState } from '../engine/srs';
import { initialStreak, type StreakState } from '../engine/streak';
import type { KnockKind } from '../host/pick';
import type { QuietHours } from '../shared/time';

export const DB_NAME = 'kk-v1';
/** 1: the original stores. 2: adds `list`. */
export const DB_VERSION = 2;

export interface Profile {
  anonId?: string;
  interests: Interest[];
  /** Local HH:MM on the quarter hour. */
  reminderTime: string;
  quiet: QuietHours | null;
  voice: boolean;
  reducedMotion: boolean;
  onboarded: boolean;
  timeZone: string;
  knocksEnabled: boolean;
}

export interface LevelRecord {
  completedAt: number;
  /** Civil-day number of the completion. */
  day: number;
  correct: number;
  total: number;
}

export interface KnockLogEntry {
  at: number;
  kind: KnockKind;
  lineId: string;
  title: string;
  body: string;
}

/** A "watch it / read it / see it" suggestion the user saved from a lesson. */
export interface ListItem {
  title: string;
  kind: RecommendKind;
  lessonId: string;
  addedAt: number;
  doneAt: number | null;
}

export interface ListEntry extends ListItem {
  key: string;
}

export type MetaKey = 'lastActivityAt';

interface KkSchema extends DBSchema {
  profile: { key: 'me'; value: Profile };
  streak: { key: 'me'; value: StreakState };
  levels: { key: string; value: LevelRecord };
  facts: { key: string; value: FactState };
  daily: { key: 'today'; value: DailyState };
  knockLog: { key: number; value: KnockLogEntry };
  meta: { key: MetaKey; value: number };
  list: { key: string; value: ListItem };
}

export type KkDb = IDBPDatabase<KkSchema>;

let dbPromise: Promise<KkDb> | null = null;

export function openDb(): Promise<KkDb> {
  dbPromise ??= openDB<KkSchema>(DB_NAME, DB_VERSION, {
    upgrade(db, oldVersion) {
      if (oldVersion < 1) {
        db.createObjectStore('profile');
        db.createObjectStore('streak');
        db.createObjectStore('levels');
        db.createObjectStore('facts');
        db.createObjectStore('daily');
        db.createObjectStore('knockLog', { autoIncrement: true });
        db.createObjectStore('meta');
      }
      if (oldVersion < 2) db.createObjectStore('list');
    },
    // Another context (the app or the SW) wants to upgrade or delete: let it.
    blocking() {
      void closeDb();
    },
    terminated() {
      dbPromise = null;
    },
  }).catch((e: unknown) => {
    dbPromise = null;
    throw e;
  });
  return dbPromise;
}

export async function closeDb(): Promise<void> {
  const p = dbPromise;
  dbPromise = null;
  if (p) {
    try {
      (await p).close();
    } catch {
      // The open failed; nothing to close.
    }
  }
}

export function defaultProfile(timeZone: string): Profile {
  return {
    interests: [],
    reminderTime: '08:30',
    quiet: { start: '21:00', end: '08:00' },
    voice: false,
    reducedMotion: false,
    onboarded: false,
    timeZone,
    knocksEnabled: false,
  };
}

export async function getProfile(): Promise<Profile | undefined> {
  return (await openDb()).get('profile', 'me');
}

export async function putProfile(p: Profile): Promise<void> {
  await (await openDb()).put('profile', p, 'me');
}

export async function getStreak(): Promise<StreakState> {
  return (await (await openDb()).get('streak', 'me')) ?? initialStreak();
}

export async function getDaily(): Promise<DailyState | undefined> {
  return (await openDb()).get('daily', 'today');
}

export async function putDaily(d: DailyState): Promise<void> {
  await (await openDb()).put('daily', d, 'today');
}

export async function getMeta(key: MetaKey): Promise<number | undefined> {
  return (await openDb()).get('meta', key);
}

async function allByKey<V>(db: KkDb, store: 'levels' | 'facts' | 'list'): Promise<Record<string, V>> {
  const tx = db.transaction(store);
  const [keys, values] = await Promise.all([tx.store.getAllKeys(), tx.store.getAll()]);
  await tx.done;
  const out: Record<string, V> = {};
  keys.forEach((k, i) => (out[k] = values[i] as V));
  return out;
}

export async function getAllLevels(): Promise<Record<string, LevelRecord>> {
  return allByKey<LevelRecord>(await openDb(), 'levels');
}

export async function getAllFacts(): Promise<Record<string, FactState>> {
  return allByKey<FactState>(await openDb(), 'facts');
}

/** One atomic write across the progress stores. */
export async function writeProgress(p: {
  levels?: Record<string, LevelRecord>;
  facts?: readonly FactState[];
  daily?: DailyState;
  streak?: StreakState;
  lastActivityAt?: number;
}): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(['levels', 'facts', 'daily', 'streak', 'meta'], 'readwrite');
  const writes: Promise<unknown>[] = [];
  for (const [id, rec] of Object.entries(p.levels ?? {})) writes.push(tx.objectStore('levels').put(rec, id));
  for (const f of p.facts ?? []) writes.push(tx.objectStore('facts').put(f, f.factId));
  if (p.daily) writes.push(tx.objectStore('daily').put(p.daily, 'today'));
  if (p.streak) writes.push(tx.objectStore('streak').put(p.streak, 'me'));
  if (p.lastActivityAt !== undefined) writes.push(tx.objectStore('meta').put(p.lastActivityAt, 'lastActivityAt'));
  await Promise.all([...writes, tx.done]);
}

export async function appendKnock(entry: KnockLogEntry): Promise<void> {
  await (await openDb()).add('knockLog', entry);
}

/** The most recent knocks, oldest first. */
export async function recentKnocks(limit = 5): Promise<KnockLogEntry[]> {
  const db = await openDb();
  const out: KnockLogEntry[] = [];
  let cursor = await db.transaction('knockLog').store.openCursor(null, 'prev');
  while (cursor && out.length < limit) {
    out.push(cursor.value);
    cursor = await cursor.continue();
  }
  return out.reverse();
}

export const listKey = (lessonId: string, title: string): string => `${lessonId}:${title}`;

/** My list, oldest first. */
export async function getList(): Promise<ListEntry[]> {
  const items = await allByKey<ListItem>(await openDb(), 'list');
  return Object.entries(items)
    .map(([key, item]) => ({ key, ...item }))
    .sort((a, b) => a.addedAt - b.addedAt || (a.key < b.key ? -1 : 1));
}

export async function putListItem(item: ListItem): Promise<string> {
  const key = listKey(item.lessonId, item.title);
  await (await openDb()).put('list', item, key);
  return key;
}

export async function getListItem(key: string): Promise<ListItem | undefined> {
  return (await openDb()).get('list', key);
}

export async function deleteListItem(key: string): Promise<void> {
  await (await openDb()).delete('list', key);
}

/** Closes the connection and deletes the whole database (every store, including My list). */
export async function deleteAllData(): Promise<void> {
  await closeDb();
  await deleteDB(DB_NAME);
}
