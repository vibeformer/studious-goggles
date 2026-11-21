/**
 * The HTTP API:
 *   PUT    /v1/subscriptions/:id        upsert, 204
 *   DELETE /v1/subscriptions/:id        204, idempotent
 *   POST   /v1/subscriptions/:id/knock  "Knock now", 202 (404 unknown, 429 within 60 s, 410 expired, 502 push error)
 *   GET    /v1/health                   {ok:true}
 */
import { corsHeaders, isAllowedOrigin } from './cors';
import type { PushSender } from './push';
import { computeNextSend } from './schedule';
import type { D1SubscriptionStore } from './store';
import { MAX_BODY_BYTES, isUuidV4, validateSubscription } from './validate';

export const KNOCK_COOLDOWN_MS = 60_000;

export interface RouteDeps {
  store: D1SubscriptionStore;
  sender: PushSender;
  now: () => number;
  allowedOrigins: ReadonlySet<string>;
}

const SUBSCRIPTION = /^\/v1\/subscriptions\/([^/]+)$/;
const KNOCK = /^\/v1\/subscriptions\/([^/]+)\/knock$/;

function respond(status: number, body: unknown, extra: Record<string, string> = {}): Response {
  const headers: Record<string, string> = { 'cache-control': 'no-store', ...extra };
  if (body === null) return new Response(null, { status, headers });
  return new Response(JSON.stringify(body), { status, headers: { ...headers, 'content-type': 'application/json' } });
}

type JsonBody = { ok: true; value: unknown } | { ok: false; status: number; error: string };

async function readJson(req: Request): Promise<JsonBody> {
  const declared = Number(req.headers.get('content-length') ?? '0');
  if (declared > MAX_BODY_BYTES) return { ok: false, status: 413, error: 'body too large' };
  const text = await req.text();
  if (new TextEncoder().encode(text).byteLength > MAX_BODY_BYTES) return { ok: false, status: 413, error: 'body too large' };
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false, status: 400, error: 'invalid JSON' };
  }
}

async function putSubscription(id: string, req: Request, deps: RouteDeps, cors: Record<string, string>): Promise<Response> {
  const body = await readJson(req);
  if (!body.ok) return respond(body.status, { error: body.error }, cors);
  const v = validateSubscription(body.value);
  if (!v.ok) return respond(400, { error: `invalid ${v.error}` }, cors);
  const s = v.value;
  const schedule = { reminder_time: s.reminderTime, time_zone: s.timeZone, quiet_start: s.quietHours?.start ?? null, quiet_end: s.quietHours?.end ?? null };
  await deps.store.upsert({ id, endpoint: s.endpoint, p256dh: s.p256dh, auth: s.auth, ...schedule, next_send_at: computeNextSend(schedule, deps.now()) });
  return respond(204, null, cors);
}

async function knockNow(id: string, deps: RouteDeps, cors: Record<string, string>): Promise<Response> {
  const row = await deps.store.get(id);
  if (!row) return respond(404, { error: 'unknown subscription' }, cors);
  const now = deps.now();
  if (!(await deps.store.claimKnock(id, now, KNOCK_COOLDOWN_MS))) {
    const retry = Math.max(1, Math.ceil(((row.last_knock_at ?? now) + KNOCK_COOLDOWN_MS - now) / 1000));
    return respond(429, { error: 'knocked recently' }, { ...cors, 'retry-after': String(retry) });
  }
  let status: number;
  try {
    ({ status } = await deps.sender.send({ endpoint: row.endpoint, p256dh: row.p256dh, auth: row.auth }, { v: 1, kind: 'knock' }));
  } catch {
    return respond(502, { error: 'push service unreachable' }, cors);
  }
  if (status === 404 || status === 410) {
    await deps.store.delete(id);
    return respond(410, { error: 'subscription expired' }, cors);
  }
  if (status < 200 || status >= 300) return respond(502, { error: 'push service error' }, cors);
  return respond(202, { ok: true }, cors);
}

export async function handleRequest(req: Request, deps: RouteDeps): Promise<Response> {
  const url = new URL(req.url);
  const origin = req.headers.get('origin');

  if (url.pathname === '/v1/health' && req.method === 'GET' && origin === null) return respond(200, { ok: true });
  if (!isAllowedOrigin(origin, deps.allowedOrigins)) return respond(403, { error: 'origin not allowed' });
  const cors = corsHeaders(origin);
  if (req.method === 'OPTIONS') return respond(204, null, cors);

  try {
    if (url.pathname === '/v1/health') return req.method === 'GET' ? respond(200, { ok: true }, cors) : respond(405, { error: 'method not allowed' }, cors);

    const knock = KNOCK.exec(url.pathname);
    if (knock) {
      if (req.method !== 'POST') return respond(405, { error: 'method not allowed' }, cors);
      const id = knock[1];
      if (!isUuidV4(id)) return respond(400, { error: 'invalid id' }, cors);
      return await knockNow(id, deps, cors);
    }

    const sub = SUBSCRIPTION.exec(url.pathname);
    if (sub) {
      const id = sub[1];
      if (req.method !== 'PUT' && req.method !== 'DELETE') return respond(405, { error: 'method not allowed' }, cors);
      if (!isUuidV4(id)) return respond(400, { error: 'invalid id' }, cors);
      if (req.method === 'PUT') return await putSubscription(id, req, deps, cors);
      await deps.store.delete(id);
      return respond(204, null, cors);
    }

    return respond(404, { error: 'not found' }, cors);
  } catch {
    return respond(500, { error: 'internal error' }, cors);
  }
}
