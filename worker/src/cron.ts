/**
 * The cron run: claims the due daily knocks (at most `batch` per run) by moving each row's
 * next_send_at to its next reminder in one D1 batch, then sends them one at a time. Claiming
 * first means a run that is cut short (for example by the CPU limit) never resends a knock.
 * Subscriptions the push service reports gone are deleted in a second batch. A failed send is
 * not retried; the user still has the local knock, and tomorrow's reminder is already scheduled.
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
  const result: CronResult = { sent: 0, failed: 0, removed: 0 };
  if (rows.length === 0) return result;
  await store.advance(rows.map((row) => ({ id: row.id, next_send_at: computeNextSend(row, nowMs) })));
  const remove: string[] = [];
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
    } else if (status >= 200 && status < 300) result.sent++;
    else result.failed++;
  }
  await store.removeAll(remove);
  return result;
}
