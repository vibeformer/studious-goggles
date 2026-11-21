import { beforeEach, describe, expect, it } from 'vitest';
import { MockPushSender } from '../src/push';
import { handleRequest, KNOCK_COOLDOWN_MS } from '../src/routes';
import { nextReminderAt } from '../src/schedule';
import { D1SubscriptionStore } from '../src/store';
import { SqliteD1 } from './d1-sqlite';
import { AUTH, ID, ID2, ORIGIN, P256DH, body, endpoint } from './fixtures';

const BASE = 'https://push.example.workers.dev';
const NOW = Date.UTC(2026, 10, 20, 12, 0);

let db: SqliteD1;
let sender: MockPushSender;
let status: number;
let now: number;

const call = (method: string, path: string, init: { body?: unknown; origin?: string | null; raw?: string } = {}) => {
  const headers: Record<string, string> = {};
  const origin = init.origin === undefined ? ORIGIN : init.origin;
  if (origin !== null) headers.origin = origin;
  let payload: string | undefined = init.raw;
  if (init.body !== undefined) payload = JSON.stringify(init.body);
  if (payload !== undefined) headers['content-type'] = 'application/json';
  return handleRequest(new Request(`${BASE}${path}`, { method, headers, body: payload }), {
    store: new D1SubscriptionStore(db),
    sender,
    now: () => now,
    allowedOrigins: new Set([ORIGIN, 'http://localhost:5173']),
  });
};

beforeEach(() => {
  db = new SqliteD1();
  status = 201;
  sender = new MockPushSender(() => status);
  now = NOW;
});

describe('happy paths', () => {
  it('reports health', async () => {
    const res = await call('GET', '/v1/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(res.headers.get('access-control-allow-origin')).toBe(ORIGIN);
    expect((await call('GET', '/v1/health', { origin: null })).status).toBe(200);
  });

  it('PUT stores only the listed fields and schedules the next knock', async () => {
    const res = await call('PUT', `/v1/subscriptions/${ID}`, { body: { ...body(), expirationTime: null, extra: 'ignored' } });
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBe(ORIGIN);
    expect(db.rows()).toEqual([
      {
        id: ID,
        endpoint: endpoint(),
        p256dh: P256DH,
        auth: AUTH,
        reminder_time: '08:30',
        time_zone: 'Europe/London',
        quiet_start: '21:00',
        quiet_end: '08:00',
        next_send_at: nextReminderAt(NOW, '08:30', 'Europe/London', { start: '21:00', end: '08:00' }),
        last_knock_at: null,
      },
    ]);
    // 12:00 UTC is past 08:30 London, so the first knock is tomorrow at 08:30 (GMT in November).
    expect(db.rows()[0].next_send_at).toBe(Date.UTC(2026, 10, 21, 8, 30));
  });

  it('PUT updates an existing subscription and keeps the knock rate limit', async () => {
    await call('PUT', `/v1/subscriptions/${ID}`, { body: body() });
    expect((await call('POST', `/v1/subscriptions/${ID}/knock`)).status).toBe(202);
    await call('PUT', `/v1/subscriptions/${ID}`, { body: body({ reminderTime: '19:45', timeZone: 'Asia/Kolkata', quietHours: null }) });
    const [r] = db.rows();
    expect(r).toMatchObject({ reminder_time: '19:45', time_zone: 'Asia/Kolkata', quiet_start: null, quiet_end: null, last_knock_at: NOW });
    expect(r.next_send_at).toBe(Date.UTC(2026, 10, 20, 14, 15)); // 19:45 IST
  });

  it('DELETE removes the row and is idempotent', async () => {
    await call('PUT', `/v1/subscriptions/${ID}`, { body: body() });
    expect((await call('DELETE', `/v1/subscriptions/${ID}`)).status).toBe(204);
    expect(db.rows()).toEqual([]);
    expect((await call('DELETE', `/v1/subscriptions/${ID}`)).status).toBe(204);
  });

  it('Knock now sends the constant knock payload', async () => {
    await call('PUT', `/v1/subscriptions/${ID}`, { body: body() });
    const res = await call('POST', `/v1/subscriptions/${ID}/knock`);
    expect(res.status).toBe(202);
    expect(sender.calls).toEqual([{ sub: { endpoint: endpoint(), p256dh: P256DH, auth: AUTH }, payload: { v: 1, kind: 'knock' } }]);
    expect(db.rows()[0].last_knock_at).toBe(NOW);
  });
});

describe('validation', () => {
  it.each([
    ['a bad uuid', 'not-a-uuid', body()],
    ['a non-v4 uuid', '3b241101-e2bb-1255-8caf-4136c566a962', body()],
    ['an endpoint host not on the allowlist', ID, body({ endpoint: 'https://evil.example/push/1' })],
    ['a look-alike endpoint host', ID, body({ endpoint: 'https://fcm.googleapis.com.evil.example/x' })],
    ['an http endpoint', ID, body({ endpoint: 'http://fcm.googleapis.com/fcm/send/1' })],
    ['a short p256dh key', ID, body({ keys: { p256dh: AUTH, auth: AUTH } })],
    ['a bad auth secret', ID, body({ keys: { p256dh: P256DH, auth: 'not base64!' } })],
    ['a bad time zone', ID, body({ timeZone: 'Mars/Olympus_Mons' })],
    ['a reminder at :13', ID, body({ reminderTime: '08:13' })],
    ['a reminder at 24:00', ID, body({ reminderTime: '24:00' })],
    ['bad quiet hours', ID, body({ quietHours: { start: '9pm', end: '08:00' } })],
  ])('rejects %s', async (_name, id, b) => {
    const res = await call('PUT', `/v1/subscriptions/${id}`, { body: b });
    expect(res.status).toBe(400);
    expect(db.rows()).toEqual([]);
  });

  it('accepts subdomains of the wildcard push hosts', async () => {
    const res = await call('PUT', `/v1/subscriptions/${ID}`, { body: body({ endpoint: 'https://wns2-par02p.notify.windows.com/w/?token=abc' }) });
    expect(res.status).toBe(204);
  });

  it('rejects invalid JSON and a body over 4 KB', async () => {
    expect((await call('PUT', `/v1/subscriptions/${ID}`, { raw: '{"endpoint":' })).status).toBe(400);
    const big = await call('PUT', `/v1/subscriptions/${ID}`, { body: body({ padding: 'x'.repeat(4096) }) });
    expect(big.status).toBe(413);
    expect(db.rows()).toEqual([]);
  });

  it('rejects a bad id on knock and unknown routes', async () => {
    expect((await call('POST', '/v1/subscriptions/nope/knock')).status).toBe(400);
    expect((await call('GET', '/v1/elsewhere')).status).toBe(404);
    expect((await call('GET', `/v1/subscriptions/${ID}`)).status).toBe(405);
  });
});

describe('CORS', () => {
  it('answers a preflight from an allowed origin', async () => {
    const res = await call('OPTIONS', `/v1/subscriptions/${ID}`, { origin: 'http://localhost:5173' });
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');
    expect(res.headers.get('access-control-allow-methods')).toContain('PUT');
    expect(res.headers.get('access-control-allow-headers')).toBe('content-type');
    expect(res.headers.get('vary')).toBe('Origin');
  });

  it('gives 403 to a foreign origin, a near-miss origin, and a missing origin on the API', async () => {
    for (const origin of ['https://evil.example', 'http://localhost:4173.evil.example', 'http://localhost:41730']) {
      const res = await call('PUT', `/v1/subscriptions/${ID}`, { body: body(), origin });
      expect(res.status).toBe(403);
      expect(res.headers.get('access-control-allow-origin')).toBeNull();
    }
    expect((await call('OPTIONS', `/v1/subscriptions/${ID}`, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await call('PUT', `/v1/subscriptions/${ID}`, { body: body(), origin: null })).status).toBe(403);
    expect(db.rows()).toEqual([]);
  });
});

describe('Knock now', () => {
  beforeEach(async () => {
    await call('PUT', `/v1/subscriptions/${ID}`, { body: body() });
  });

  it('gives 404 for an unknown id', async () => {
    expect((await call('POST', `/v1/subscriptions/${ID2}/knock`)).status).toBe(404);
  });

  it('gives 429 for a second knock within 60 s, then allows one after', async () => {
    expect((await call('POST', `/v1/subscriptions/${ID}/knock`)).status).toBe(202);
    now += KNOCK_COOLDOWN_MS - 1;
    const res = await call('POST', `/v1/subscriptions/${ID}/knock`);
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe('1');
    expect(sender.calls).toHaveLength(1);
    now += 1;
    expect((await call('POST', `/v1/subscriptions/${ID}/knock`)).status).toBe(202);
    expect(sender.calls).toHaveLength(2);
  });

  it('deletes the row and gives 410 when the push service says the subscription is gone', async () => {
    status = 410;
    expect((await call('POST', `/v1/subscriptions/${ID}/knock`)).status).toBe(410);
    expect(db.rows()).toEqual([]);
  });

  it('gives 502 for other push errors and keeps the row', async () => {
    status = 500;
    expect((await call('POST', `/v1/subscriptions/${ID}/knock`)).status).toBe(502);
    expect(db.rows()).toHaveLength(1);
  });
});
