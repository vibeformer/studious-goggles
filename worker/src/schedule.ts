/** When each subscription gets its next daily knock. Pure: the time is passed in. */
import { MS_PER_MINUTE, nextReminderAt, type QuietHours } from '../../src/shared/time';

export { nextReminderAt };

export interface ScheduleFields {
  reminder_time: string;
  time_zone: string;
  quiet_start: string | null;
  quiet_end: string | null;
  /** Absent for a new or updated subscription; set when a knock was due. */
  next_send_at?: number | null;
}

export function quietOf(row: Pick<ScheduleFields, 'quiet_start' | 'quiet_end'>): QuietHours | null {
  return row.quiet_start !== null && row.quiet_end !== null ? { start: row.quiet_start, end: row.quiet_end } : null;
}

/**
 * The next send instant. Without `next_send_at`: the first reminder after now. After a knock
 * was due at `next_send_at`: the reminder on a later civil day, so a user gets at most one
 * daily knock per day even when a cron run is late.
 */
export function computeNextSend(row: ScheduleFields, nowMs: number): number {
  const quiet = quietOf(row);
  if (row.next_send_at === undefined || row.next_send_at === null) {
    return nextReminderAt(nowMs, row.reminder_time, row.time_zone, quiet);
  }
  return nextReminderAt(Math.max(nowMs, row.next_send_at) + MS_PER_MINUTE, row.reminder_time, row.time_zone, quiet);
}
