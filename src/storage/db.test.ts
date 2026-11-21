import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { afterEach, describe, expect, it } from 'vitest';
import { learnFact } from '../engine/srs';
import { initialStreak, recordGoal } from '../engine/streak';
import {
  DB_NAME,
  appendKnock,
  closeDb,
  defaultProfile,
  deleteAllData,
  getAllFacts,
  getAllLevels,
  getList,
  getMeta,
  getProfile,
  getStreak,
  openDb,
  putListItem,
  putProfile,
  recentKnocks,
  writeProgress,
} from './db';

afterEach(async () => {
  await deleteAllData();
});

describe('db', () => {
  it('has every store and sensible defaults', async () => {
    const db = await openDb();
    expect([...db.objectStoreNames].sort()).toEqual(['daily', 'facts', 'knockLog', 'levels', 'list', 'meta', 'profile', 'streak']);
    expect(await getProfile()).toBeUndefined();
    expect(await getStreak()).toEqual(initialStreak());
  });

  it('writes progress atomically and reads it back', async () => {
    const fact = learnFact('maps-01-f1', 'maps-01', 'recall', 100);
    const streak = recordGoal(initialStreak(), 1_000, 'UTC');
    await writeProgress({ levels: { 'maps-01': { completedAt: 1_000, day: 100, correct: 4, total: 5 } }, facts: [fact], streak, lastActivityAt: 1_000 });
    expect(await getAllLevels()).toEqual({ 'maps-01': { completedAt: 1_000, day: 100, correct: 4, total: 5 } });
    expect(await getAllFacts()).toEqual({ 'maps-01-f1': fact });
    expect((await getStreak()).count).toBe(1);
    expect(await getMeta('lastActivityAt')).toBe(1_000);
  });

  it('keeps the knock log in order and returns the most recent entries', async () => {
    for (let i = 1; i <= 7; i++) await appendKnock({ at: i, kind: 'daily', lineId: `l${i}`, title: 't', body: 'b' });
    expect((await recentKnocks(5)).map((k) => k.lineId)).toEqual(['l3', 'l4', 'l5', 'l6', 'l7']);
  });

  it('deleteAllData removes everything, including My list', async () => {
    await putProfile(defaultProfile('UTC'));
    await putListItem({ title: 'A film', kind: 'film', lessonId: 'films-01', addedAt: 1, doneAt: null });
    expect(await getList()).toHaveLength(1);
    await deleteAllData();
    expect(await getProfile()).toBeUndefined();
    expect(await getList()).toEqual([]);
  });

  it('upgrades a version 1 database without losing progress', async () => {
    await closeDb();
    const v1 = await openDB(DB_NAME, 1, {
      upgrade(db) {
        for (const s of ['profile', 'streak', 'levels', 'facts', 'daily', 'meta']) db.createObjectStore(s);
        db.createObjectStore('knockLog', { autoIncrement: true });
      },
    });
    await v1.put('levels', { completedAt: 5, day: 1, correct: 1, total: 1 }, 'maps-01');
    v1.close();
    expect(Object.keys(await getAllLevels())).toEqual(['maps-01']);
    expect(await getList()).toEqual([]);
  });
});
