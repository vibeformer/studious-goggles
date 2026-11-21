import { beforeEach, describe, expect, it, vi } from 'vitest';
import { runDue } from '../src/cron';
import { MockPushSender, type PushTarget } from '../src/push';
import { D1SubscriptionStore } from '../src/store';
import { SqliteD1 } from './d1-sqlite';
import { endpoint, row } from './fixtures';

const MIN = 60_000;
const DUE = Date.UTC(2026, 10, 20, 8, 30); // 08:30 London (GMT)
const NOW = DUE + 5 * MIN;

let db: SqliteD1;
let store: D1SubscriptionStore;

const seed = async (n: number, at: (i: number) => number) => {
  for (let i = 1; i <= n; i++) await store.upsert(row({ id: `id-${String(i).padStart(2, '0')}`, endpoint: endpoint(i), next_send_at: at(i) }));
};
const nextOf = (id: string) => db.rows().find((r) => r.id === id)?.next_send_at;

beforeEach(() => {
  db = new SqliteD1();
  store = new D1SubscriptionStore(db);
});

describe('runDue', () => {
  it('sends only the due rows, with the constant daily payload', async () => {
    await store.upsert(row({ id: 'late', endpoint: endpoint(1), next_send_at: DUE - 60 * MIN }));
    await store.upsert(row({ id: 'due', endpoint: endpoint(2), next_send_at: NOW }));
    await store.upsert(row({ id: 'later', endpoint: endpoint(3), next_send_at: NOW + MIN }));
    const sender = new MockPushSender();
    const r = await runDue(store, sender, NOW, 20);
    expect(r).toEqual({ sent: 2, failed: 0, removed: 0 });
    expect(sender.calls.map((c) => c.sub.endpoint)).toEqual([endpoint(1), endpoint(2)]);
    expect(sender.calls.every((c) => c.payload.v === 1 && c.payload.kind === 'daily')).toBe(true);
    expect(nextOf('later')).toBe(NOW + MIN);
  });

  it('respects the batch limit, oldest first, and leaves the rest for the next run', async () => {
    await seed(25, (i) => DUE - i * MIN);
    const sender = new MockPushSender();
    expect((await runDue(store, sender, NOW, 20)).sent).toBe(20);
    expect(sender.calls.map((c) => c.sub.endpoint)).toEqual(Array.from({ length: 20 }, (_, k) => endpoint(25 - k)));
    expect((await store.due(NOW, 100)).map((r) => r.id)).toEqual(['id-05', 'id-04', 'id-03', 'id-02', 'id-01']);
    expect((await runDue(store, new MockPushSender(), NOW, 20)).sent).toBe(5);
    expect(await store.due(NOW, 100)).toEqual([]);
  });

  it('deletes rows the push service reports gone (404 or 410)', async () => {
    await seed(3, () => DUE);
    const gone: Record<string, number> = { [endpoint(1)]: 410, [endpoint(3)]: 404 };
    const sender = new MockPushSender((s: PushTarget) => gone[s.endpoint] ?? 201);
    expect(await runDue(store, sender, NOW, 20)).toEqual({ sent: 1, failed: 0, removed: 2 });
    expect(db.rows().map((r) => r.id)).toEqual(['id-02']);
  });

  it('moves next_send_at to the reminder on the next civil day, also after a failed send', async () => {
    await seed(3, () => DUE);
    const sender = new MockPushSender((s) => (s.endpoint === endpoint(2) ? 500 : 201));
    vi.spyOn(sender, 'send').mockImplementationOnce(async () => {
      throw new Error('network down');
    });
    expect(await runDue(store, sender, NOW, 20)).toEqual({ sent: 1, failed: 2, removed: 0 });
    for (const id of ['id-01', 'id-02', 'id-03']) expect(nextOf(id)).toBe(Date.UTC(2026, 10, 21, 8, 30));
  });

  it('keeps the local reminder time across a DST change', async () => {
    // London springs forward on 2026-03-29: 08:30 GMT one day, 08:30 BST (07:30 UTC) the next.
    const due = Date.UTC(2026, 2, 28, 8, 30);
    await store.upsert(row({ id: 'dst', next_send_at: due }));
    await runDue(store, new MockPushSender(), due + 2 * MIN, 20);
    expect(nextOf('dst')).toBe(Date.UTC(2026, 2, 29, 7, 30));
  });

  it('applies all writes in a single batch, and none when nothing is due', async () => {
    await seed(4, () => DUE);
    const batch = vi.spyOn(db, 'batch');
    const sender = new MockPushSender((s) => (s.endpoint === endpoint(4) ? 410 : 201));
    await runDue(store, sender, NOW, 20);
    expect(batch).toHaveBeenCalledTimes(1);
    expect(batch.mock.calls[0][0]).toHaveLength(4);
    batch.mockClear();
    expect(await runDue(store, sender, NOW, 20)).toEqual({ sent: 0, failed: 0, removed: 0 });
    expect(batch).not.toHaveBeenCalled();
  });
});
