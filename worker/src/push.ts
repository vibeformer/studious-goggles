/**
 * Sending a Web Push. The payload is always the constant {v:1, kind}: the device picks the
 * host line from its own progress, so the server never learns streak or lesson data.
 */
import { buildPushPayload } from '@block65/webcrypto-web-push';

export type KnockKind = 'daily' | 'knock';

export interface KnockPayload {
  v: 1;
  kind: KnockKind;
}

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushSender {
  /** The push service's HTTP status. Throws on a network failure. */
  send(sub: PushTarget, payload: KnockPayload): Promise<{ status: number }>;
}

/** publicKey: base64url of the 65-byte uncompressed P-256 point. privateKey: the JWK `d`. */
export interface VapidConfig {
  subject: string;
  publicKey: string;
  privateKey: string;
}

export type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: Uint8Array<ArrayBuffer> }) => Promise<Response>;

/** Four hours: a knock that cannot be delivered by then is dropped. */
export const PUSH_TTL_SECONDS = 14_400;

export class WebPushSender implements PushSender {
  constructor(
    private readonly vapid: VapidConfig,
    // A wrapper, not a stored `fetch`: Workers reject fetch called with another `this`.
    private readonly fetchImpl: FetchLike = (url, init) => fetch(url, init),
  ) {}

  async send(sub: PushTarget, payload: KnockPayload): Promise<{ status: number }> {
    const req = await buildPushPayload(
      { data: { v: payload.v, kind: payload.kind }, options: { ttl: PUSH_TTL_SECONDS, urgency: 'normal' } },
      { endpoint: sub.endpoint, expirationTime: null, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      this.vapid,
    );
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers[k] = v;
    const res = await this.fetchImpl(sub.endpoint, { method: req.method.toUpperCase(), headers, body: req.body });
    await res.body?.cancel();
    return { status: res.status };
  }
}

/** Records pushes instead of sending them (tests and `wrangler dev` with PUSH_MODE=mock). */
export class MockPushSender implements PushSender {
  readonly calls: { sub: PushTarget; payload: KnockPayload }[] = [];

  constructor(
    private readonly respond: (sub: PushTarget) => number = () => 201,
    private readonly log?: (message: string) => void,
  ) {}

  async send(sub: PushTarget, payload: KnockPayload): Promise<{ status: number }> {
    this.calls.push({ sub, payload });
    // Never log the endpoint or keys.
    this.log?.(`mock push: kind=${payload.kind}`);
    return { status: this.respond(sub) };
  }
}
