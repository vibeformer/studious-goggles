/**
 * Daily-knock client: feature detection, the iOS Home Screen guidance, enabling and disabling
 * knocks, "Knock now" with its fallbacks, and the delete-my-data flow.
 * A failed knock never breaks the app: server knock -> local service-worker knock -> in-app knock.
 */
import type { Profile } from '../storage/db';
import { PushUnavailable, postToServiceWorker, type PushApi, type SwPoster } from './api';

export const IOS_GUIDANCE =
  'On iPhone or iPad, daily knocks work after you add this app to your Home Screen (Share → Add to Home Screen) on iOS 16.4 or later. Then open it from the Home Screen and turn knocks on.';

export interface PushEnv {
  userAgent: string;
  platform: string;
  maxTouchPoints: number;
  standalone: boolean;
  hasServiceWorker: boolean;
  hasPushManager: boolean;
  hasNotification: boolean;
}

export function detectEnv(): PushEnv {
  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { standalone?: boolean }) : undefined;
  const standalone =
    nav?.standalone === true || (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches);
  return {
    userAgent: nav?.userAgent ?? '',
    platform: nav?.platform ?? '',
    maxTouchPoints: nav?.maxTouchPoints ?? 0,
    standalone,
    hasServiceWorker: !!nav && 'serviceWorker' in nav,
    hasPushManager: typeof window !== 'undefined' && 'PushManager' in window,
    hasNotification: typeof Notification !== 'undefined',
  };
}

/** iPhone, iPod, or iPad (iPadOS reports itself as a Mac with touch). */
export function isIos(env: PushEnv): boolean {
  return /iPhone|iPad|iPod/.test(env.userAgent) || (env.platform === 'MacIntel' && env.maxTouchPoints > 1);
}

/** On iOS, web push works only in an installed Home Screen app. */
export function iosNeedsInstall(env: PushEnv): boolean {
  return isIos(env) && !env.standalone;
}

export type KnockSupport = 'ios-install' | 'unsupported' | 'ok';

export function knockSupport(env: PushEnv): KnockSupport {
  if (iosNeedsInstall(env)) return 'ios-install';
  if (!env.hasServiceWorker || !env.hasNotification) return 'unsupported';
  return 'ok';
}

export type Permission = 'granted' | 'denied' | 'default';

export interface ClientDeps {
  env?: PushEnv;
  permission?: () => Permission;
  requestPermission?: () => Promise<Permission>;
  postLocal?: SwPoster;
  randomId?: () => string;
}

const currentPermission = (): Permission => (typeof Notification !== 'undefined' ? Notification.permission : 'denied');
const askPermission = async (): Promise<Permission> =>
  typeof Notification !== 'undefined' ? Notification.requestPermission() : 'denied';

export type EnableResult =
  | { status: 'enabled'; anonId: string }
  /** Notifications are allowed, but there is no push server: knocks are local only. */
  | { status: 'local-only' }
  | { status: 'ios-install' }
  | { status: 'unsupported' }
  | { status: 'denied' }
  | { status: 'error'; message: string };

/** Call only from a user gesture: it may show the browser's permission prompt. */
export async function enableKnocks(api: PushApi, profile: Profile, deps: ClientDeps = {}): Promise<EnableResult> {
  const support = knockSupport(deps.env ?? detectEnv());
  if (support !== 'ok') return { status: support };
  const permission = await (deps.requestPermission ?? askPermission)();
  if (permission !== 'granted') return { status: 'denied' };
  const anonId = profile.anonId ?? (deps.randomId ?? (() => crypto.randomUUID()))();
  try {
    // Real push subscriptions (pushManager.subscribe) arrive with the Worker in FEAT-005.
    await api.register({ id: anonId, subscription: null, reminderTime: profile.reminderTime, timeZone: profile.timeZone, quietHours: profile.quiet });
    return { status: 'enabled', anonId };
  } catch (e) {
    if (e instanceof PushUnavailable) return { status: 'local-only' };
    return { status: 'error', message: e instanceof Error ? e.message : String(e) };
  }
}

/** Re-sends the reminder settings (after a change of time, quiet hours, or time zone). */
export async function updateKnocks(api: PushApi, profile: Profile): Promise<void> {
  if (!profile.knocksEnabled || !profile.anonId) return;
  try {
    await api.register({ id: profile.anonId, subscription: null, reminderTime: profile.reminderTime, timeZone: profile.timeZone, quietHours: profile.quiet });
  } catch {
    // Local knocks still work; the next change or app start retries.
  }
}

async function unsubscribePush(): Promise<void> {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const sub = await reg?.pushManager?.getSubscription();
    await sub?.unsubscribe();
  } catch {
    // Nothing subscribed, or no service worker.
  }
}

/** Turns daily knocks off: removes the server record, then unsubscribes. Throws if the server refuses. */
export async function disableKnocks(api: PushApi, profile: Profile): Promise<void> {
  if (profile.anonId) await api.remove(profile.anonId);
  await unsubscribePush();
}

export type KnockVia = 'sent' | 'local' | 'in-app';

/**
 * "Knock now": asks the server when subscribed, falls back to a local service-worker knock,
 * and finally to an in-app knock (always available, needs no permission).
 */
export async function knockNow(api: PushApi, profile: Profile, deps: ClientDeps = {}): Promise<KnockVia> {
  if ((deps.permission ?? currentPermission)() !== 'granted') return 'in-app';
  if (profile.knocksEnabled && profile.anonId) {
    try {
      return await api.knockNow(profile.anonId);
    } catch {
      // Fall through to the local knock.
    }
  }
  try {
    await (deps.postLocal ?? postToServiceWorker)({ type: 'local-knock', kind: 'knock' });
    return 'local';
  } catch {
    return 'in-app';
  }
}

/**
 * Delete my data: the server record first (so nothing is left behind), then the push
 * subscription, then everything on the device. Throws if the server refuses, unless `force`
 * ("Delete on this device anyway").
 */
export async function deleteMyData(api: PushApi, profile: Profile, wipeLocal: () => Promise<void>, opts: { force?: boolean } = {}): Promise<void> {
  if (profile.anonId && !opts.force) await api.remove(profile.anonId);
  await unsubscribePush();
  await wipeLocal();
}
