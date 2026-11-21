/** Request validation at the trust boundary. Anything not listed here is ignored, never stored. */
import { isValidTimeZone, parseHHMM, type QuietHours } from '../../src/shared/time';

export const MAX_BODY_BYTES = 4096;
const MAX_ENDPOINT_LENGTH = 1024;
const MAX_TZ_LENGTH = 64;

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const QUARTER_HOUR = /^([01]\d|2[0-3]):(00|15|30|45)$/;
const BASE64URL = /^[A-Za-z0-9_-]+={0,2}$/;

/** Push service hosts. A leading '.' matches any subdomain. */
const PUSH_HOSTS = ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'push.services.mozilla.com', 'web.push.apple.com', '.push.apple.com', '.notify.windows.com'];

export interface SubscriptionInput {
  endpoint: string;
  p256dh: string;
  auth: string;
  reminderTime: string;
  timeZone: string;
  quietHours: QuietHours | null;
}

export type Validation<T> = { ok: true; value: T } | { ok: false; error: string };

export function isUuidV4(id: string): boolean {
  return UUID_V4.test(id);
}

export function isAllowedPushEndpoint(endpoint: string): boolean {
  if (endpoint.length > MAX_ENDPOINT_LENGTH) return false;
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.port !== '' || url.username !== '' || url.password !== '') return false;
  const host = url.hostname;
  return PUSH_HOSTS.some((h) => (h.startsWith('.') ? host.endsWith(h) && host.length > h.length : host === h));
}

/** The decoded length of a base64url string, or null when it is not base64url. */
export function base64UrlByteLength(s: string): number | null {
  if (!BASE64URL.test(s)) return null;
  const body = s.replace(/=+$/, '');
  if (body.length % 4 === 1) return null;
  return Math.floor((body.length * 3) / 4);
}

const isHHMM = (v: unknown): v is string => typeof v === 'string' && parseHHMM(v) !== null;

export function validateSubscription(body: unknown): Validation<SubscriptionInput> {
  if (typeof body !== 'object' || body === null) return { ok: false, error: 'body must be a JSON object' };
  const b = body as Record<string, unknown>;
  const keys = (typeof b.keys === 'object' && b.keys !== null ? b.keys : {}) as Record<string, unknown>;
  if (typeof b.endpoint !== 'string' || !isAllowedPushEndpoint(b.endpoint)) return { ok: false, error: 'endpoint' };
  if (typeof keys.p256dh !== 'string' || base64UrlByteLength(keys.p256dh) !== 65) return { ok: false, error: 'keys.p256dh' };
  if (typeof keys.auth !== 'string' || base64UrlByteLength(keys.auth) !== 16) return { ok: false, error: 'keys.auth' };
  if (typeof b.reminderTime !== 'string' || !QUARTER_HOUR.test(b.reminderTime)) return { ok: false, error: 'reminderTime' };
  if (typeof b.timeZone !== 'string' || b.timeZone.length > MAX_TZ_LENGTH || !isValidTimeZone(b.timeZone)) return { ok: false, error: 'timeZone' };
  let quietHours: QuietHours | null = null;
  if (b.quietHours !== null && b.quietHours !== undefined) {
    const q = b.quietHours as Record<string, unknown>;
    if (typeof q !== 'object' || !isHHMM(q.start) || !isHHMM(q.end)) return { ok: false, error: 'quietHours' };
    quietHours = { start: q.start, end: q.end };
  }
  return {
    ok: true,
    value: { endpoint: b.endpoint, p256dh: keys.p256dh, auth: keys.auth, reminderTime: b.reminderTime, timeZone: b.timeZone, quietHours },
  };
}
