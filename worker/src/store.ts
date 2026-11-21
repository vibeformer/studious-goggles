/** Subscription rows in D1. Every query uses the primary key or idx_next_send. */
import type { D1Like } from './d1';

export interface SubscriptionRow {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  reminder_time: string;
  time_zone: string;
  quiet_start: string | null;
  quiet_end: string | null;
  next_send_at: number;
  last_knock_at: number | null;
}

const COLUMNS = 'id, endpoint, p256dh, auth, reminder_time, time_zone, quiet_start, quiet_end, next_send_at, last_knock_at';

export class D1SubscriptionStore {
  constructor(private readonly db: D1Like) {}

  get(id: string): Promise<SubscriptionRow | null> {
    return this.db.prepare(`SELECT ${COLUMNS} FROM subscriptions WHERE id = ?`).bind(id).first<SubscriptionRow>();
  }

  /** Inserts or replaces the subscription; an update keeps last_knock_at (the rate limit). */
  async upsert(row: Omit<SubscriptionRow, 'last_knock_at'>): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO subscriptions (id, endpoint, p256dh, auth, reminder_time, time_zone, quiet_start, quiet_end, next_send_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET endpoint = excluded.endpoint, p256dh = excluded.p256dh, auth = excluded.auth,
           reminder_time = excluded.reminder_time, time_zone = excluded.time_zone, quiet_start = excluded.quiet_start,
           quiet_end = excluded.quiet_end, next_send_at = excluded.next_send_at`,
      )
      .bind(row.id, row.endpoint, row.p256dh, row.auth, row.reminder_time, row.time_zone, row.quiet_start, row.quiet_end, row.next_send_at)
      .run();
  }

  async delete(id: string): Promise<void> {
    await this.db.prepare('DELETE FROM subscriptions WHERE id = ?').bind(id).run();
  }

  /**
   * Records a "Knock now" at `at` unless the previous one was less than `cooldownMs` ago.
   * Returns false when rate limited. One conditional write, so parallel requests cannot both win.
   */
  async claimKnock(id: string, at: number, cooldownMs: number): Promise<boolean> {
    const res = await this.db
      .prepare('UPDATE subscriptions SET last_knock_at = ? WHERE id = ? AND (last_knock_at IS NULL OR last_knock_at <= ?)')
      .bind(at, id, at - cooldownMs)
      .run();
    return res.meta.changes > 0;
  }

  /** The rows whose knock is due, oldest first (an indexed range scan). */
  async due(nowMs: number, limit: number): Promise<SubscriptionRow[]> {
    const { results } = await this.db
      .prepare(`SELECT ${COLUMNS} FROM subscriptions WHERE next_send_at <= ? ORDER BY next_send_at LIMIT ?`)
      .bind(nowMs, limit)
      .all<SubscriptionRow>();
    return results;
  }

  /** Applies a cron run's writes in one batch: the new send times and the expired subscriptions. */
  async applyCron(advance: readonly { id: string; next_send_at: number }[], remove: readonly string[]): Promise<void> {
    const statements = [
      ...advance.map((a) => this.db.prepare('UPDATE subscriptions SET next_send_at = ? WHERE id = ?').bind(a.next_send_at, a.id)),
      ...remove.map((id) => this.db.prepare('DELETE FROM subscriptions WHERE id = ?').bind(id)),
    ];
    if (statements.length > 0) await this.db.batch(statements);
  }
}
