/**
 * The knock: reads progress from IndexedDB, picks the host line (and the next level's teaser
 * question, when it has one), shows the notification, logs it, and tells open windows.
 * Used by the service worker (src/sw.ts) and by the in-app knock fallback.
 */
import type { ChapterPack, CoursePack } from './content/loader';
import { nextLevel } from './engine/session';
import { daysAway, goalDoneToday } from './engine/streak';
import { seedFrom } from './engine/rng';
import { composeKnock, type Knock, type KnockKind } from './host/pick';
import { appendKnock, getAllLevels, getMeta, getProfile, getStreak, recentKnocks } from './storage/db';

export interface KnockContent {
  course: CoursePack;
  chapters: readonly ChapterPack[];
}

export interface KnockMessage extends Knock {
  type: 'knocked';
  kind: KnockKind;
  at: number;
}

/** The next level's title and teaser question for the user's interests, if content is available. */
async function nextLevelInfo(content: KnockContent | null, interests: Parameters<typeof nextLevel>[2]) {
  if (!content) return null;
  const completed = new Set(Object.keys(await getAllLevels()));
  const id = nextLevel(content.course, completed, interests);
  if (!id) return null;
  const lesson = content.chapters.flatMap((c) => c.lessons).find((l) => l.id === id);
  const meta = content.course.chapters.flatMap((c) => c.levels).find((l) => l.id === id);
  return { title: lesson?.title ?? meta?.title ?? null, teaser: lesson?.teaser?.question ?? null };
}

export async function prepareKnock(kind: KnockKind, nowMs: number, content: KnockContent | null, fallbackTz = 'UTC'): Promise<Knock> {
  const [profile, streak, lastActivityAt, recent] = await Promise.all([getProfile(), getStreak(), getMeta('lastActivityAt'), recentKnocks(5)]);
  const tz = profile?.timeZone ?? fallbackTz;
  const next = await nextLevelInfo(content, profile?.interests ?? []);
  return composeKnock({
    daysAway: lastActivityAt === undefined ? 0 : Math.max(0, daysAway(lastActivityAt, nowMs, tz)),
    goalDoneToday: goalDoneToday(streak, nowMs, tz),
    nextLevelTitle: next?.title ?? null,
    teaser: next?.teaser ?? null,
    seed: seedFrom(`${kind}${nowMs}`),
    recent: recent.map((k) => k.lineId),
    kind,
  });
}

export interface KnockTarget {
  showNotification(title: string, options?: NotificationOptions): Promise<void>;
}

export interface ShowKnockDeps {
  now: number;
  content: KnockContent | null;
  target: KnockTarget;
  postToClients(msg: KnockMessage): Promise<void>;
  /** Absolute URLs. */
  iconUrl: string;
  appUrl: string;
  fallbackTz?: string;
}

/** The last fallback: no notification, just the knock (shown by the app in a dialog) and its log entry. */
export async function inAppKnock(kind: KnockKind, nowMs: number, content: KnockContent | null, fallbackTz?: string): Promise<KnockMessage> {
  const knock = await prepareKnock(kind, nowMs, content, fallbackTz);
  await appendKnock({ at: nowMs, kind, lineId: knock.lineId, title: knock.title, body: knock.body });
  return { type: 'knocked', kind, at: nowMs, ...knock };
}

export async function showKnock(kind: KnockKind, deps: ShowKnockDeps): Promise<KnockMessage> {
  const knock = await prepareKnock(kind, deps.now, deps.content, deps.fallbackTz);
  await deps.target.showNotification(knock.title, {
    body: knock.body,
    tag: 'knock',
    icon: deps.iconUrl,
    badge: deps.iconUrl,
    data: { url: deps.appUrl },
  });
  await appendKnock({ at: deps.now, kind, lineId: knock.lineId, title: knock.title, body: knock.body });
  const msg: KnockMessage = { type: 'knocked', kind, at: deps.now, ...knock };
  await deps.postToClients(msg);
  return msg;
}
