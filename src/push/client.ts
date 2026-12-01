/**
 * Daily-knock client: feature detection, the iOS Home Screen guidance, enabling and disabling
 * knocks, "Knock now" with its fallbacks, and the delete-my-data flow.
 * A failed knock never breaks the app: server knock -> local service-worker knock -> in-app knock.
 */
import { runtime } from '../config/runtime';
import type { Profile } from '../storage/db';
import { NoServiceWorker, PushUnavailable, postToServiceWorker, type PushApi, type Registration, type SwPoster } from './api';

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

/** Returns the browser's push subscription (real mode only). */
export type Subscriber = () => Promise<PushSubscriptionJSON>;

export interface ClientDeps {
  env?: PushEnv;
  permission?: () => Permission;
  requestPermission?: () => Promise<Permission>;
  postLocal?: SwPoster;
  randomId?: () => string;
  subscribe?: Subscriber;
}

/** Decodes base64url (the VAPID public key) for `applicationServerKey`. */
export function base64UrlToBytes(s: string): Uint8Array<ArrayBuffer> {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * The push subscription for this app: the existing one, or a new one for the build's VAPID key.
 * Needs notification permission already granted.
 */
export async function subscribePush(vapidKey: string | null = runtime.vapidPublicKey): Promise<PushSubscriptionJSON> {
  if (!vapidKey) throw new Error('This build has no VAPID public key');
  const sw = typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined;
  const found = await sw?.getRegistration();
  if (!sw || !found) throw new NoServiceWorker();
  // A first visit may still be installing the service worker; subscribing needs an active one.
  const reg = found.active ? found : await sw.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(vapidKey) }));
  return sub.toJSON();
}

/** What the server needs: in real mode, with the push subscription; otherwise without one. */
async function registrationFor(api: PushApi, id: string, profile: Profile, subscribe: Subscriber = () => subscribePush()): Promise<Registration> {
  const subscription = api.mode === 'real' ? await subscribe() : null;
  return { id, subscription, reminderTime: profile.reminderTime, timeZone: profile.timeZone, quietHours: profile.quiet };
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
  const env = deps.env ?? detectEnv();
  const support = knockSupport(env);
  if (support !== 'ok') return { status: support };
  if (api.mode === 'real' && !env.hasPushManager) return { status: 'unsupported' };
  const permission = await (deps.requestPermission ?? askPermission)();
  if (permission !== 'granted') return { status: 'denied' };
  const anonId = profile.anonId ?? (deps.randomId ?? (() => crypto.randomUUID()))();
  try {
    await api.register(await registrationFor(api, anonId, profile, deps.subscribe));
    return { status: 'enabled', anonId };
  } catch (e) {
    if (e instanceof PushUnavailable) return { status: 'local-only' };
    return { status: 'error', message: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Re-sends the reminder settings (after a change of time, quiet hours, or time zone).
 * Returns false when the knock server could not be updated; true otherwise (including when knocks are off).
 */
export async function updateKnocks(api: PushApi, profile: Profile, deps: Pick<ClientDeps, 'subscribe'> = {}): Promise<boolean> {
  if (!profile.knocksEnabled || !profile.anonId) return true;
  try {
    await api.register(await registrationFor(api, profile.anonId, profile, deps.subscribe));
    return true;
  } catch {
    // Local knocks still work; the next change or app start retries.
    return false;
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
