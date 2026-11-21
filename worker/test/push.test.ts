import { describe, expect, it } from 'vitest';
import { PUSH_TTL_SECONDS, WebPushSender, type FetchLike } from '../src/push';

const b64url = (bytes: ArrayBuffer | Uint8Array) => Buffer.from(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)).toString('base64url');
const fromB64url = (s: string) => new Uint8Array(Buffer.from(s, 'base64url'));

/** A VAPID pair in the generate-vapid format: raw public point and the JWK `d`. */
async function vapidPair() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const publicKey = b64url(await crypto.subtle.exportKey('raw', pair.publicKey));
  const { d } = await crypto.subtle.exportKey('jwk', pair.privateKey);
  return { publicKey, privateKey: d!, verifyKey: pair.publicKey };
}

/** A browser-like subscription: an ECDH P-256 public key and a 16-byte auth secret. */
async function subscription() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  return {
    endpoint: 'https://fcm.googleapis.com/fcm/send/abc123',
    p256dh: b64url(await crypto.subtle.exportKey('raw', pair.publicKey)),
    auth: b64url(crypto.getRandomValues(new Uint8Array(16))),
  };
}

describe('WebPushSender', () => {
  it('POSTs an aes128gcm payload with VAPID authorization and a 4-hour TTL', async () => {
    const vapid = await vapidPair();
    const sub = await subscription();
    const calls: { url: string; init: Parameters<FetchLike>[1] }[] = [];
    const fetchImpl: FetchLike = async (url, init) => {
      calls.push({ url, init });
      return new Response(null, { status: 201 });
    };
    const sender = new WebPushSender({ subject: 'https://knock.example.pages.dev', publicKey: vapid.publicKey, privateKey: vapid.privateKey }, fetchImpl);

    expect(await sender.send(sub, { v: 1, kind: 'daily' })).toEqual({ status: 201 });
    expect(calls).toHaveLength(1);
    const { url, init } = calls[0];
    expect(url).toBe(sub.endpoint);
    expect(init.method).toBe('POST');
    expect(init.headers['content-encoding']).toBe('aes128gcm');
    expect(init.headers.ttl).toBe(String(PUSH_TTL_SECONDS));
    expect(init.headers.ttl).toBe('14400');
    expect(init.headers.urgency).toBe('normal');
    expect(init.headers['content-length']).toBe(String(init.body.byteLength));
    // RFC 8188 header: 16-byte salt, record size 4096, a 65-byte key id (the sender's ephemeral key).
    expect(new DataView(init.body.buffer, init.body.byteOffset + 16, 4).getUint32(0)).toBe(4096);
    expect(init.body[20]).toBe(65);

    const auth = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(init.headers.authorization);
    expect(auth).not.toBeNull();
    const [, header, claims, signature, k] = auth!;
    expect(k).toBe(vapid.publicKey);
    expect(JSON.parse(Buffer.from(header, 'base64url').toString())).toEqual({ typ: 'JWT', alg: 'ES256' });
    const jwt = JSON.parse(Buffer.from(claims, 'base64url').toString()) as { aud: string; sub: string; exp: number };
    expect(jwt.aud).toBe('https://fcm.googleapis.com');
    expect(jwt.sub).toBe('https://knock.example.pages.dev');
    expect(jwt.exp).toBeGreaterThan(Date.now() / 1000);
    const valid = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      vapid.verifyKey,
      fromB64url(signature),
      new TextEncoder().encode(`${header}.${claims}`),
    );
    expect(valid).toBe(true);
  });

  it('returns the push service status, such as 410 for an expired subscription', async () => {
    const vapid = await vapidPair();
    const sender = new WebPushSender(
      { subject: 'https://knock.example.pages.dev', publicKey: vapid.publicKey, privateKey: vapid.privateKey },
      async () => new Response('gone', { status: 410 }),
    );
    expect(await sender.send(await subscription(), { v: 1, kind: 'knock' })).toEqual({ status: 410 });
  });
});
