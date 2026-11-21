/** Shared Worker test data. */
import type { SubscriptionRow } from '../src/store';

export const ORIGIN = 'http://localhost:4173';
export const ID = '3b241101-e2bb-4255-8caf-4136c566a962';
export const ID2 = '9f1c2a4e-7b3d-4c5e-a6f7-0123456789ab';

const b64url = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64url');
/** A 65-byte uncompressed point and a 16-byte auth secret (shape only; not a real key). */
export const P256DH = b64url(Uint8Array.from({ length: 65 }, (_, i) => (i === 0 ? 4 : i)));
export const AUTH = b64url(Uint8Array.from({ length: 16 }, (_, i) => i + 1));

export const endpoint = (n = 1) => `https://fcm.googleapis.com/fcm/send/device-${n}`;

export const body = (over: Record<string, unknown> = {}) => ({
  endpoint: endpoint(),
  keys: { p256dh: P256DH, auth: AUTH },
  reminderTime: '08:30',
  timeZone: 'Europe/London',
  quietHours: { start: '21:00', end: '08:00' },
  ...over,
});

export const row = (over: Partial<SubscriptionRow> = {}): Omit<SubscriptionRow, 'last_knock_at'> => ({
  id: ID,
  endpoint: endpoint(),
  p256dh: P256DH,
  auth: AUTH,
  reminder_time: '08:30',
  time_zone: 'Europe/London',
  quiet_start: null,
  quiet_end: null,
  next_send_at: 0,
  ...over,
});
