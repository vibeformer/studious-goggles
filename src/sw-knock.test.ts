import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { realContent } from './app/test-content';
import { brand } from './config/brand';
import { linesFor } from './host/lines';
import { fillLine } from './host/pick';
import { deleteAllData, putProfile, defaultProfile, recentKnocks, writeProgress } from './storage/db';
import { inAppKnock, showKnock, type KnockContent } from './sw-knock';

const content = realContent();
const NOW = Date.UTC(2026, 2, 10, 9, 0);

function deps(c: KnockContent | null) {
  const showNotification = vi.fn(async () => {});
  const postToClients = vi.fn(async () => {});
  return {
    showNotification,
    postToClients,
    d: { now: NOW, content: c, target: { showNotification }, postToClients, iconUrl: 'https://example.test/icons/icon-192.png', appUrl: 'https://example.test/app/#/session' },
  };
}

const lineTexts = (cat: Parameters<typeof linesFor>[0], level?: string) => linesFor(cat).map((l) => fillLine(l.text, { level }));

afterEach(async () => {
  await deleteAllData();
});

describe('showKnock', () => {
  it("uses the next level's teaser question as the body, with the host line in the title", async () => {
    await putProfile({ ...defaultProfile('Europe/London'), onboarded: true });
    const { d, showNotification, postToClients } = deps(content);
    const msg = await showKnock('daily', d);
    const maps01 = content.lessons.get('maps-01')!;
    expect(msg.body).toBe(maps01.teaser!.question);
    expect(lineTexts('knock.day1', maps01.title).map((t) => `${brand.hostName}: ${t}`)).toContain(msg.title);
    expect(showNotification).toHaveBeenCalledWith(msg.title, {
      body: maps01.teaser!.question,
      tag: 'knock',
      icon: d.iconUrl,
      badge: d.iconUrl,
      data: { url: d.appUrl },
    });
    expect(postToClients).toHaveBeenCalledWith(expect.objectContaining({ type: 'knocked', kind: 'daily', body: msg.body }));
    expect((await recentKnocks()).map((k) => k.lineId)).toEqual([msg.lineId]);

    // After maps-01, the teaser comes from maps-02.
    await writeProgress({ levels: { 'maps-01': { completedAt: NOW - 1, day: 1, correct: 5, total: 5 } } });
    expect((await showKnock('daily', deps(content).d)).body).toBe(content.lessons.get('maps-02')!.teaser!.question);
  });

  it('uses the host-line body when the next level has no teaser, or content is unavailable', async () => {
    const noTeaser: KnockContent = {
      course: content.course,
      chapters: content.chapters.map((c) => ({ ...c, lessons: c.lessons.map((l) => ({ ...l, teaser: undefined })) })),
    };
    const a = await showKnock('daily', deps(noTeaser).d);
    expect(a.title).toBe(`${brand.hostName} is at your door`);
    expect(lineTexts('knock.day1', content.lessons.get('maps-01')!.title)).toContain(a.body);

    const b = await showKnock('knock', deps(null).d);
    expect(b.title).toBe(`${brand.hostName} is at your door`);
    expect(lineTexts('knockNow')).toContain(b.body);
  });

  it('avoids repeating the last knock line, and logs in-app knocks too', async () => {
    const first = await showKnock('knock', deps(null).d);
    const second = await inAppKnock('knock', NOW + 1, null);
    expect(second.lineId).not.toBe(first.lineId);
    expect((await recentKnocks()).map((k) => k.lineId)).toEqual([first.lineId, second.lineId]);
  });
});
