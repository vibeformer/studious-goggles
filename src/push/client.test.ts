import { describe, expect, it, vi } from 'vitest';
import { defaultProfile, type Profile } from '../storage/db';
import { MOCK_PUSH_KEY, MockPushApi, OffPushApi, type PushApi } from './api';
import { deleteMyData, enableKnocks, iosNeedsInstall, knockNow, knockSupport, type PushEnv } from './client';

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
