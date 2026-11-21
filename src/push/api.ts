/**
 * The push server interface. FEAT-005 adds HttpPushApi (the Worker). Until then the app runs in
 * mock mode (E2E: a fake "server" in localStorage that knocks through the service worker) or off
 * (local service-worker knocks only).
 */
import type { PushMode } from '../config/runtime';
import type { QuietHours } from '../shared/time';

export class PushUnavailable extends Error {
  constructor(message = 'Daily knocks from the server are not available in this build') {
    super(message);
    this.name = 'PushUnavailable';
  }
}

export class NoServiceWorker extends Error {
  constructor() {
    super('No active service worker');
    this.name = 'NoServiceWorker';
  }
}

export interface Registration {
  id: string;
  /** Null in mock and off modes, which never subscribe to a push service. */
  subscription: PushSubscriptionJSON | null;
  reminderTime: string;
  timeZone: string;
  quietHours: QuietHours | null;
}

export interface PushApi {
  readonly mode: PushMode;
  register(reg: Registration): Promise<void>;
  remove(id: string): Promise<void>;
  /** 'sent': the server pushed a knock. 'local': the service worker showed one itself. */
  knockNow(id: string): Promise<'sent' | 'local'>;
}

export type SwMessage = { type: 'mock-push' | 'local-knock'; kind: 'daily' | 'knock' };
export type SwPoster = (msg: SwMessage) => Promise<void>;

/** Posts a message to the active service worker; throws NoServiceWorker when there is none. */
export const postToServiceWorker: SwPoster = async (msg) => {
  const sw = typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined;
  const reg = sw ? await sw.getRegistration() : undefined;
  const active = reg?.active ?? sw?.controller ?? null;
  if (!active) throw new NoServiceWorker();
  active.postMessage(msg);
};

export const MOCK_PUSH_KEY = 'kk-mock-push';

export interface MockRecord extends Registration {
  registeredAt: string;
}

type KeyValueStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** A stand-in server: keeps the record in localStorage and knocks through the service worker. */
export class MockPushApi implements PushApi {
  readonly mode = 'mock' as const;
  constructor(
    private readonly storage: KeyValueStore = localStorage,
    private readonly post: SwPoster = postToServiceWorker,
  ) {}

  record(): MockRecord | null {
    const raw = this.storage.getItem(MOCK_PUSH_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as MockRecord;
    } catch {
      return null;
    }
  }

  async register(reg: Registration): Promise<void> {
    const rec: MockRecord = { ...reg, registeredAt: new Date().toISOString() };
    this.storage.setItem(MOCK_PUSH_KEY, JSON.stringify(rec));
  }

  async remove(id: string): Promise<void> {
    if (this.record()?.id === id) this.storage.removeItem(MOCK_PUSH_KEY);
  }

  async knockNow(id: string): Promise<'sent' | 'local'> {
    if (this.record()?.id !== id) throw new Error('Unknown subscription');
    await this.post({ type: 'mock-push', kind: 'knock' });
    return 'sent';
  }
}

/** No server: registering is refused, and a knock is a local service-worker knock. */
export class OffPushApi implements PushApi {
  readonly mode = 'off' as const;
  constructor(private readonly post: SwPoster = postToServiceWorker) {}

  async register(): Promise<void> {
    throw new PushUnavailable();
  }

  async remove(): Promise<void> {}

  async knockNow(): Promise<'sent' | 'local'> {
    await this.post({ type: 'local-knock', kind: 'knock' });
    return 'local';
  }
}

/** The API for this build. 'real' needs HttpPushApi (FEAT-005); until then it behaves like 'off'. */
export function createPushApi(mode: PushMode): PushApi {
  return mode === 'mock' ? new MockPushApi() : new OffPushApi();
}
