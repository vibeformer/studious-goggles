/**
 * The cron run: sends the due daily knocks, at most `batch` per run, one at a time, and
 * applies all its writes in a single D1 batch. A failed send is not retried (to keep writes
 * minimal); the user still has the local knock, and tomorrow's reminder is scheduled.
 */
import type { PushSender } from './push';
import { computeNextSend } from './schedule';
import type { D1SubscriptionStore } from './store';

export interface CronResult {
  sent: number;
  failed: number;
  removed: number;
}

export async function runDue(store: D1SubscriptionStore, sender: PushSender, nowMs: number, batch: number): Promise<CronResult> {
  const rows = await store.due(nowMs, batch);
  const advance: { id: string; next_send_at: number }[] = [];
  const remove: string[] = [];
  const result: CronResult = { sent: 0, failed: 0, removed: 0 };
  for (const row of rows) {
    let status = 0;
    try {
      ({ status } = await sender.send({ endpoint: row.endpoint, p256dh: row.p256dh, auth: row.auth }, { v: 1, kind: 'daily' }));
    } catch {
      status = 0;
    }
    if (status === 404 || status === 410) {
      // The browser dropped the subscription.
      remove.push(row.id);
      result.removed++;
      continue;
    }
    if (status >= 200 && status < 300) result.sent++;
    else result.failed++;
    advance.push({ id: row.id, next_send_at: computeNextSend(row, nowMs) });
  }
  await store.applyCron(advance, remove);
  return result;
}
