/**
 * Worker entry point: the push API (fetch) and the daily-knock cron (scheduled).
 * The only module that uses Cloudflare-specific types.
 */
import { parseOrigins } from './cors';
import { runDue } from './cron';
import type { D1Like } from './d1';
import { MockPushSender, WebPushSender, type PushSender } from './push';
import { handleRequest } from './routes';
import { D1SubscriptionStore } from './store';

interface Env {
  DB: D1Database;
  ALLOWED_ORIGINS: string;
  VAPID_PUBLIC_KEY: string;
  /** Secret: `wrangler secret put VAPID_PRIVATE_KEY`, or worker/.dev.vars for wrangler dev. */
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT: string;
  CRON_BATCH_SIZE: string;
  PUSH_MODE: string;
}

/** Stays well under the free plan's 50 subrequests per invocation. */
const MAX_BATCH = 45;

function batchSize(env: Env): number {
  const n = Number.parseInt(env.CRON_BATCH_SIZE, 10);
  return Number.isFinite(n) && n > 0 ? Math.min(n, MAX_BATCH) : 20;
}

function vapidConfigured(env: Env): boolean {
  return !!env.VAPID_PUBLIC_KEY && !!env.VAPID_PRIVATE_KEY && !!env.VAPID_SUBJECT;
}

function senderFor(env: Env): PushSender {
  if (env.PUSH_MODE === 'mock') return new MockPushSender(() => 201, (m) => console.log(m));
  return new WebPushSender({ subject: env.VAPID_SUBJECT, publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY ?? '' });
}

const storeFor = (env: Env) => {
  const db: D1Like = env.DB;
  return new D1SubscriptionStore(db);
};

export default {
  async fetch(request, env): Promise<Response> {
    return handleRequest(request, {
      store: storeFor(env),
      sender: senderFor(env),
      now: () => Date.now(),
      allowedOrigins: parseOrigins(env.ALLOWED_ORIGINS),
    });
  },

  async scheduled(_controller, env, ctx): Promise<void> {
    if (env.PUSH_MODE !== 'mock' && !vapidConfigured(env)) {
      // Leave every row untouched, so nobody loses a day's knock once the keys are set.
      console.error('cron: VAPID keys are not configured; no knocks sent');
      return;
    }
    ctx.waitUntil(
      runDue(storeFor(env), senderFor(env), Date.now(), batchSize(env)).then((r) => console.log(`cron: sent ${r.sent}, failed ${r.failed}, removed ${r.removed}`)),
    );
  },
} satisfies ExportedHandler<Env>;
