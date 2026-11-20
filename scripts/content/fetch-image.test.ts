import { describe, expect, it, vi } from 'vitest';
import { candidateWidths, COMMONS_API, fetchCommonsImage, fileSlug, MAX_BYTES } from './fetch-image';
import { WikiClient } from './wiki';

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
const jpeg = (bytes: number) => new Response(new Uint8Array(bytes), { status: 200, headers: { 'content-type': 'image/jpeg' } });

function commonsMock(license: string, sizes: Record<number, number>, contentType = 'image/jpeg') {
  return vi.fn<typeof fetch>(async (input) => {
    const url = new URL(String(input));
    if (url.hostname === 'upload.wikimedia.org') {
      const w = Number(/\/(\d+)px-/.exec(url.pathname)?.[1]);
      return contentType === 'image/jpeg' ? jpeg(sizes[w]) : new Response(new Uint8Array(10), { headers: { 'content-type': contentType } });
    }
    const w = Number(url.searchParams.get('iiurlwidth') ?? 0);
    const info = {
      url: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Test_Painting.jpg',
      width: 2000,
      height: 3000,
      mime: 'image/jpeg',
      ...(w ? { thumburl: `https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Test_Painting.jpg/${w}px-Test_Painting.jpg`, thumbwidth: w, thumbheight: Math.round(w * 1.5) } : {}),
      extmetadata: {
        ObjectName: { value: 'Test Painting' },
        Artist: { value: '<a href="//en.wikipedia.org/wiki/Painter">A. Painter</a>' },
        DateTimeOriginal: { value: '1889' },
        LicenseShortName: { value: license },
      },
    };
    return json({ query: { pages: [{ title: 'File:Test Painting.jpg', imageinfo: [info] }] } });
  });
}

describe('fetchCommonsImage', () => {
  it('keeps the long edge within 1200 px', () => {
    expect(candidateWidths(2000, 3000)).toEqual([500, 330, 250]);
    expect(candidateWidths(3000, 2000)).toEqual([960, 500, 330, 250]);
    expect(candidateWidths(800, 600)).toEqual([800, 500, 330, 250]);
    expect(fileSlug('File:Mona Lisa, by Leonardo da Vinci.jpg')).toBe('mona-lisa-by-leonardo-da-vinci');
  });

  it('downloads the largest thumbnail under the size cap and records the metadata', async () => {
    const fetchMock = commonsMock('Public domain', { 500: MAX_BYTES + 1, 330: 90_000 });
    const client = new WikiClient({ api: COMMONS_API, fetch: fetchMock, minGapMs: 0 });
    const { fileName, entry, bytes } = await fetchCommonsImage(client, 'File:Test Painting.jpg', () => new Date('2026-11-20T00:00:00Z'));
    expect(fileName).toBe('test-painting.jpg');
    expect(bytes.byteLength).toBe(90_000);
    expect(entry).toEqual({
      commonsTitle: 'File:Test Painting.jpg',
      commonsUrl: 'https://commons.wikimedia.org/wiki/File:Test_Painting.jpg',
      title: 'Test Painting',
      artist: 'A. Painter',
      date: '1889',
      license: 'Public domain',
      width: 330,
      height: 495,
      bytes: 90_000,
      mime: 'image/jpeg',
      fetchedAt: '2026-11-20T00:00:00.000Z',
    });
    const headers = fetchMock.mock.calls[0][1]?.headers as Record<string, string>;
    expect(headers['User-Agent']).toMatch(/^KnockAndKnowLessonBot\/0\.1 /);
    expect(new URL(String(fetchMock.mock.calls[0][0])).hostname).toBe('commons.wikimedia.org');
  });

  it('refuses licenses outside the public-domain and CC0 allowlist', async () => {
    const fetchMock = commonsMock('CC BY-SA 4.0', { 500: 10 });
    const client = new WikiClient({ api: COMMONS_API, fetch: fetchMock, minGapMs: 0 });
    await expect(fetchCommonsImage(client, 'File:Test Painting.jpg')).rejects.toThrow(/not public domain or CC0/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('refuses thumbnails that are not JPEG or WebP', async () => {
    const client = new WikiClient({ api: COMMONS_API, fetch: commonsMock('CC0', {}, 'image/png'), minGapMs: 0 });
    await expect(fetchCommonsImage(client, 'File:Test Painting.jpg')).rejects.toThrow(/not JPEG or WebP/);
  });
});
