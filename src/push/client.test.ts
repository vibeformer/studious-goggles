import { describe, expect, it, vi } from 'vitest';
import { defaultProfile, type Profile } from '../storage/db';
import { HttpPushApi, MOCK_PUSH_KEY, MockPushApi, OffPushApi, PushHttpError, createPushApi, type FetchLike, type PushApi } from './api';
import { base64UrlToBytes, deleteMyData, enableKnocks, iosNeedsInstall, knockNow, knockSupport, updateKnocks, type PushEnv } from './client';

const UA = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
  ipadDesktop: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
  android: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36',
};

const env = (over: Partial<PushEnv>): PushEnv => ({
  userAgent: UA.android,
  platform: 'Linux armv8l',
  maxTouchPoints: 5,
  standalone: false,
  hasServiceWorker: true,
  hasPushManager: true,
  hasNotification: true,
  ...over,
});

const profile = (over: Partial<Profile> = {}): Profile => ({ ...defaultProfile('Europe/London'), onboarded: true, ...over });

function memoryStorage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m };
}

describe('iOS detection', () => {
  it.each([
    ['iPhone in Safari', env({ userAgent: UA.iphone, platform: 'iPhone' }), true],
    ['iPhone from the Home Screen', env({ userAgent: UA.iphone, platform: 'iPhone', standalone: true }), false],
    ['iPad with a desktop user agent', env({ userAgent: UA.ipadDesktop, platform: 'MacIntel', maxTouchPoints: 5 }), true],
    ['iPad installed', env({ userAgent: UA.ipadDesktop, platform: 'MacIntel', maxTouchPoints: 5, standalone: true }), false],
    ['a Mac without touch', env({ userAgent: UA.mac, platform: 'MacIntel', maxTouchPoints: 0 }), false],
    ['Android', env({}), false],
  ])('%s', (_name, e, needsInstall) => {
    expect(iosNeedsInstall(e)).toBe(needsInstall);
    expect(knockSupport(e)).toBe(needsInstall ? 'ios-install' : 'ok');
  });

  it('reports browsers without notifications as unsupported', () => {
    expect(knockSupport(env({ hasNotification: false }))).toBe('unsupported');
    expect(knockSupport(env({ hasServiceWorker: false }))).toBe('unsupported');
  });
});

describe('enableKnocks', () => {
  it('shows iOS guidance without requesting permission outside the Home Screen app', async () => {
    const requestPermission = vi.fn(async () => 'granted' as const);
    const api = new MockPushApi(memoryStorage(), async () => {});
    const register = vi.spyOn(api, 'register');
    const r = await enableKnocks(api, profile(), { env: env({ userAgent: UA.iphone, platform: 'iPhone' }), requestPermission });
    expect(r).toEqual({ status: 'ios-install' });
    expect(requestPermission).not.toHaveBeenCalled();
    expect(register).not.toHaveBeenCalled();
  });

  it('registers with the mock server after permission is granted', async () => {
    const storage = memoryStorage();
    const api = new MockPushApi(storage, async () => {});
    const r = await enableKnocks(api, profile({ reminderTime: '07:45' }), { env: env({}), requestPermission: async () => 'granted', randomId: () => 'id-1' });
    expect(r).toEqual({ status: 'enabled', anonId: 'id-1' });
    const rec = JSON.parse(storage.m.get(MOCK_PUSH_KEY)!);
    expect(rec).toMatchObject({ id: 'id-1', reminderTime: '07:45', timeZone: 'Europe/London', quietHours: { start: '21:00', end: '08:00' }, subscription: null });
  });

  it('reports a denied permission and, with no server, local-only knocks', async () => {
    expect(await enableKnocks(new OffPushApi(async () => {}), profile(), { env: env({}), requestPermission: async () => 'denied' })).toEqual({ status: 'denied' });
    expect(await enableKnocks(new OffPushApi(async () => {}), profile(), { env: env({}), requestPermission: async () => 'granted' })).toEqual({ status: 'local-only' });
  });
});

describe('knockNow', () => {
  const failing: PushApi = {
    mode: 'mock',
    register: async () => {},
    remove: async () => {},
    knockNow: async () => {
      throw new Error('server down');
    },
  };

  it('falls back to a local service-worker knock when the server knock fails', async () => {
    const postLocal = vi.fn(async () => {});
    const via = await knockNow(failing, profile({ knocksEnabled: true, anonId: 'id-1' }), { permission: () => 'granted', postLocal });
    expect(via).toBe('local');
    expect(postLocal).toHaveBeenCalledWith({ type: 'local-knock', kind: 'knock' });
  });

  it('falls back to an in-app knock when there is no service worker or no permission', async () => {
    const noSw = vi.fn(async () => {
      throw new Error('no sw');
    });
    expect(await knockNow(failing, profile({ knocksEnabled: true, anonId: 'id-1' }), { permission: () => 'granted', postLocal: noSw })).toBe('in-app');
    const spy = vi.spyOn(failing, 'knockNow');
    expect(await knockNow(failing, profile({ knocksEnabled: true, anonId: 'id-1' }), { permission: () => 'default' })).toBe('in-app');
    expect(spy).not.toHaveBeenCalled();
  });

  it('asks the mock server, which knocks through the service worker', async () => {
    const storage = memoryStorage();
    const post = vi.fn(async () => {});
    const api = new MockPushApi(storage, post);
    await api.register({ id: 'id-1', subscription: null, reminderTime: '08:30', timeZone: 'UTC', quietHours: null });
    expect(await knockNow(api, profile({ knocksEnabled: true, anonId: 'id-1' }), { permission: () => 'granted' })).toBe('sent');
    expect(post).toHaveBeenCalledWith({ type: 'mock-push', kind: 'knock' });
  });

  it('without a server, knocks locally', async () => {
    const post = vi.fn(async () => {});
    expect(await knockNow(new OffPushApi(post), profile(), { permission: () => 'granted', postLocal: post })).toBe('local');
  });
});

describe('deleteMyData', () => {
  it('removes the server record before wiping the device', async () => {
    const calls: string[] = [];
    const api: PushApi = {
      mode: 'mock',
      register: async () => {},
      remove: async (id) => void calls.push(`remove:${id}`),
      knockNow: async () => 'sent',
    };
    await deleteMyData(api, profile({ anonId: 'id-1', knocksEnabled: true }), async () => void calls.push('wipe'));
    expect(calls).toEqual(['remove:id-1', 'wipe']);
  });

  it('keeps local data when the server refuses, unless forced', async () => {
    const wipe = vi.fn(async () => {});
    const api: PushApi = {
      mode: 'mock',
      register: async () => {},
      remove: async () => {
        throw new Error('offline');
      },
      knockNow: async () => 'sent',
    };
    await expect(deleteMyData(api, profile({ anonId: 'id-1' }), wipe)).rejects.toThrow('offline');
    expect(wipe).not.toHaveBeenCalled();
    await deleteMyData(api, profile({ anonId: 'id-1' }), wipe, { force: true });
    expect(wipe).toHaveBeenCalledTimes(1);
  });
});

describe('HttpPushApi (real mode)', () => {
  const API = 'https://push.example.workers.dev/';
  const ID = '3b241101-e2bb-4255-8caf-4136c566a962';
  const SUB: PushSubscriptionJSON = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
    expirationTime: null,
    keys: { p256dh: 'BPublicKey', auth: 'authSecret' },
  };

  function recorder(status = 204) {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchImpl: FetchLike = async (url, init) => {
      calls.push({ url, init });
      return new Response(null, { status });
    };
    return { calls, fetchImpl };
  }

  it('register PUTs the subscription and schedule as JSON, without credentials', async () => {
    const { calls, fetchImpl } = recorder(204);
    await new HttpPushApi(API, fetchImpl).register({ id: ID, subscription: SUB, reminderTime: '08:30', timeZone: 'Europe/London', quietHours: { start: '21:00', end: '08:00' } });
    expect(calls).toHaveLength(1);
    const { url, init } = calls[0];
    expect(url).toBe(`https://push.example.workers.dev/v1/subscriptions/${ID}`);
    expect(init.method).toBe('PUT');
    expect(init.headers).toEqual({ 'content-type': 'application/json' });
    expect(init.credentials).toBe('omit');
    expect(init.signal).toBeInstanceOf(AbortSignal);
    // Only what the server stores: no expirationTime, no progress.
    expect(JSON.parse(init.body as string)).toEqual({
      endpoint: SUB.endpoint,
      keys: SUB.keys,
      reminderTime: '08:30',
      timeZone: 'Europe/London',
      quietHours: { start: '21:00', end: '08:00' },
    });
  });

  it('register refuses without a push subscription, and throws on a server error', async () => {
    const { calls, fetchImpl } = recorder(400);
    const api = new HttpPushApi(API, fetchImpl);
    await expect(api.register({ id: ID, subscription: null, reminderTime: '08:30', timeZone: 'UTC', quietHours: null })).rejects.toThrow('No push subscription');
    expect(calls).toHaveLength(0);
    await expect(api.register({ id: ID, subscription: SUB, reminderTime: '08:30', timeZone: 'UTC', quietHours: null })).rejects.toBeInstanceOf(PushHttpError);
  });

  it('remove DELETEs the record and treats 404 as already gone', async () => {
    const ok = recorder(204);
    await new HttpPushApi(API, ok.fetchImpl).remove(ID);
    expect(ok.calls[0]).toMatchObject({ url: `https://push.example.workers.dev/v1/subscriptions/${ID}`, init: { method: 'DELETE', body: undefined } });
    await expect(new HttpPushApi(API, recorder(404).fetchImpl).remove(ID)).resolves.toBeUndefined();
    await expect(new HttpPushApi(API, recorder(503).fetchImpl).remove(ID)).rejects.toBeInstanceOf(PushHttpError);
  });

  it('knockNow POSTs to /knock and reports a sent knock on 202', async () => {
    const { calls, fetchImpl } = recorder(202);
    expect(await new HttpPushApi(API, fetchImpl).knockNow(ID)).toBe('sent');
    expect(calls[0]).toMatchObject({ url: `https://push.example.workers.dev/v1/subscriptions/${ID}/knock`, init: { method: 'POST' } });
  });

  it.each([
    ['rate limited (429)', async () => new Response(null, { status: 429 })],
    ['subscription expired (410)', async () => new Response(null, { status: 410 })],
    ['offline', async () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('a failed server knock (%s) falls back to a local knock', async (_name, impl) => {
    const postLocal = vi.fn(async () => {});
    const api = new HttpPushApi(API, impl as FetchLike);
    expect(await knockNow(api, profile({ knocksEnabled: true, anonId: ID }), { permission: () => 'granted', postLocal })).toBe('local');
    expect(postLocal).toHaveBeenCalledWith({ type: 'local-knock', kind: 'knock' });
  });

  it('aborts a request after the 10 s timeout, which also falls back to a local knock', async () => {
    vi.useFakeTimers();
    try {
      const hang: FetchLike = (_url, init) =>
        new Promise((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))));
      const postLocal = vi.fn(async () => {});
      const via = knockNow(new HttpPushApi(API, hang), profile({ knocksEnabled: true, anonId: ID }), { permission: () => 'granted', postLocal });
      await vi.advanceTimersByTimeAsync(9_999);
      expect(postLocal).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(await via).toBe('local');
    } finally {
      vi.useRealTimers();
    }
  });

  it('enableKnocks subscribes to push and registers the subscription', async () => {
    const { calls, fetchImpl } = recorder(204);
    const subscribe = vi.fn(async () => SUB);
    const r = await enableKnocks(new HttpPushApi(API, fetchImpl), profile(), { env: env({}), requestPermission: async () => 'granted', randomId: () => ID, subscribe });
    expect(r).toEqual({ status: 'enabled', anonId: ID });
    expect(subscribe).toHaveBeenCalledTimes(1);
    expect(JSON.parse(calls[0].init.body as string)).toMatchObject({ endpoint: SUB.endpoint, timeZone: 'Europe/London' });
  });

  it('enableKnocks reports an error when subscribing fails, and unsupported without PushManager', async () => {
    const api = new HttpPushApi(API, recorder(204).fetchImpl);
    const failing = async () => {
      throw new Error('push service unavailable');
    };
    expect(await enableKnocks(api, profile(), { env: env({}), requestPermission: async () => 'granted', subscribe: failing })).toEqual({ status: 'error', message: 'push service unavailable' });
    const requestPermission = vi.fn(async () => 'granted' as const);
    expect(await enableKnocks(api, profile(), { env: env({ hasPushManager: false }), requestPermission })).toEqual({ status: 'unsupported' });
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it('updateKnocks re-registers with the current subscription (for example after a time zone change)', async () => {
    const { calls, fetchImpl } = recorder(204);
    expect(await updateKnocks(new HttpPushApi(API, fetchImpl), profile({ knocksEnabled: true, anonId: ID, timeZone: 'Asia/Tokyo' }), { subscribe: async () => SUB })).toBe(true);
    expect(calls[0].init.method).toBe('PUT');
    expect(JSON.parse(calls[0].init.body as string)).toMatchObject({ endpoint: SUB.endpoint, timeZone: 'Asia/Tokyo' });
  });
  it('updateKnocks reports when the knock server could not be updated', async () => {
    const { fetchImpl } = recorder(500);
    expect(await updateKnocks(new HttpPushApi(API, fetchImpl), profile({ knocksEnabled: true, anonId: ID }), { subscribe: async () => SUB })).toBe(false);
  });

  it('createPushApi picks the Worker in real mode', () => {
    expect(createPushApi('real', API).mode).toBe('real');
    expect(createPushApi('real', null).mode).toBe('off');
    expect(createPushApi('off').mode).toBe('off');
  });

  it('decodes the base64url VAPID key for applicationServerKey', () => {
    const bytes = Uint8Array.from({ length: 65 }, (_, i) => (i * 37) % 256);
    expect(base64UrlToBytes(Buffer.from(bytes).toString('base64url'))).toEqual(bytes);
  });
});
