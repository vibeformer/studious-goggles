/**
 * Service worker: precaches the app shell, packs, map chunk, icons, and lesson artworks for
 * offline use, and shows knocks. FEAT-005 adds the `push` listener for server knocks.
 */
import { clientsClaim } from 'workbox-core';
import { cleanupOutdatedCaches, matchPrecache, precacheAndRoute } from 'workbox-precaching';
import type { ChapterPack, CoursePack } from './content/loader';
import type { KnockKind } from './host/pick';
import { showKnock, type KnockContent, type KnockMessage } from './sw-knock';

declare const self: ServiceWorkerGlobalScope;

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
void self.skipWaiting();
clientsClaim();

const BASE = import.meta.env.BASE_URL;
const scoped = (path: string): string => new URL(path, self.registration.scope).href;

async function packJson<T>(name: string): Promise<T> {
  const url = `${BASE}packs/${name}`;
  // fetch() from the SW skips its own routes, so read the precache first (offline-safe).
  const res = (await matchPrecache(url)) ?? (await fetch(url));
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return (await res.json()) as T;
}

async function knockContent(): Promise<KnockContent | null> {
  try {
    const course = await packJson<CoursePack>('course.json');
    const chapters = await Promise.all(course.chapters.map((c) => packJson<ChapterPack>(`${encodeURIComponent(c.id)}.json`)));
    return { course, chapters };
  } catch {
    return null;
  }
}

async function postToClients(msg: KnockMessage): Promise<void> {
  const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const c of all) c.postMessage(msg);
}

async function knock(kind: KnockKind): Promise<void> {
  await showKnock(kind, {
    now: Date.now(),
    content: await knockContent(),
    target: self.registration,
    postToClients,
    iconUrl: scoped('icons/icon-192.png'),
    appUrl: scoped('app/#/session'),
    fallbackTz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  });
}

self.addEventListener('message', (event) => {
  const data = event.data as { type?: unknown; kind?: unknown } | null;
  if (data?.type !== 'mock-push' && data?.type !== 'local-knock') return;
  event.waitUntil(knock(data.kind === 'daily' ? 'daily' : 'knock'));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data as { url?: unknown } | null;
  const url = typeof data?.url === 'string' ? data.url : scoped('app/#/session');
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const app = windows.find((w) => new URL(w.url).pathname.startsWith(new URL(scoped('app/')).pathname));
      if (app) {
        await app.focus();
        await app.navigate(url).catch(() => undefined);
        return;
      }
      await self.clients.openWindow(url);
    })(),
  );
});
