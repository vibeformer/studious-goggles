import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decodeEntities, htmlToText, WikiClient } from './wiki';

const fixture = readFileSync(new URL('./__fixtures__/parse-sample.html', import.meta.url), 'utf8');

describe('htmlToText', () => {
  it('keeps prose, drops references, edit links, styles, and scripts', () => {
    expect(htmlToText(fixture).split('\n')).toEqual([
      'Imaginary line halfway between the poles',
      'The equator is the circle of latitude that divides Earth into the Northern and Southern Hemispheres. It is about 40,075 km long & it is 0° latitude.',
      'Geodesy',
      'Its latitude is 0°, by definition.',
      'A second line\u2014after a break.',
      'Ecuador',
      'Kenya \u2013 East Africa',
      'Country',
      'Gabon',
      'The "last" paragraph\'s end.',
    ]);
  });

  it('removes inline tags without adding spaces', () => {
    expect(htmlToText('<p>Equ<b>at</b>or<sup class="reference">[2]</sup>s</p>')).toBe('Equators');
  });

  it('decodes named and numeric entities', () => {
    expect(decodeEntities('&amp;&lt;&gt;&quot;&#39;&#x41;&#66;&ndash;&unknown;')).toBe('&<>"\'AB\u2013&unknown;');
  });
});

describe('WikiClient', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const json = (body: unknown, init: ResponseInit = {}) =>
    new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' }, ...init });
  const queryBody = { query: { pages: [{ title: 'Equator', revisions: [{ revid: 42, timestamp: '2026-11-01T00:00:00Z' }] }] } };
  const parseBody = { parse: { title: 'Equator', revid: 42, text: '<p>The <b>equator</b>.</p>' } };

  it('sends a descriptive User-Agent and the expected query parameters', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => json(queryBody));
    const client = new WikiClient({ fetch: fetchMock, contact: 'author@example.org' });
    await expect(client.resolve('Equater')).resolves.toEqual({ title: 'Equator', revid: 42, timestamp: '2026-11-01T00:00:00Z' });
    const [url, init] = fetchMock.mock.calls[0];
    const params = new URL(String(url)).searchParams;
    expect(new URL(String(url)).origin + new URL(String(url)).pathname).toBe('https://en.wikipedia.org/w/api.php');
    expect(Object.fromEntries(params)).toMatchObject({
      action: 'query',
      prop: 'revisions',
      rvprop: 'ids|timestamp',
      titles: 'Equater',
      redirects: '1',
      formatversion: '2',
      format: 'json',
      maxlag: '5',
    });
    const headers = init?.headers as Record<string, string>;
    expect(headers['User-Agent']).toBe(
      'KnockAndKnowLessonBot/0.1 (Kiroween 2026 hackathon; low-volume cached fetches; author@example.org)',
    );
  });

  it('fetches revision text through action=parse and converts it', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => json(parseBody));
    const client = new WikiClient({ fetch: fetchMock });
    await expect(client.fetchRevisionText(42)).resolves.toEqual({ title: 'Equator', revid: 42, text: 'The equator.' });
    const params = new URL(String(fetchMock.mock.calls[0][0])).searchParams;
    expect(Object.fromEntries(params)).toMatchObject({
      action: 'parse',
      oldid: '42',
      prop: 'text|revid',
      disableeditsection: '1',
      disablelimitreport: '1',
      maxlag: '5',
    });
    const headers = fetchMock.mock.calls[0][1]?.headers as Record<string, string>;
    expect(headers['User-Agent']).toBe('KnockAndKnowLessonBot/0.1 (Kiroween 2026 hackathon; low-volume cached fetches)');
  });

  it('sends requests one at a time with at least a 1000 ms gap', async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const starts: number[] = [];
    const ends: number[] = [];
    const fetchMock = vi.fn(async (url: URL | RequestInfo) => {
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      starts.push(Date.now());
      await new Promise((r) => setTimeout(r, 300));
      inFlight--;
      ends.push(Date.now());
      return json(String(url).includes('action=parse') ? parseBody : queryBody);
    });
    const client = new WikiClient({ fetch: fetchMock as typeof fetch });
    const all = Promise.all([client.resolve('A'), client.fetchRevisionText(1), client.resolve('B')]);
    await vi.advanceTimersByTimeAsync(10_000);
    await all;
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(maxInFlight).toBe(1);
    expect(starts[1] - ends[0]).toBeGreaterThanOrEqual(1000);
    expect(starts[2] - ends[1]).toBeGreaterThanOrEqual(1000);
  });

  it('retries HTTP 429 honoring Retry-After, and maxlag errors with a 5 s default', async () => {
    const starts: number[] = [];
    const replies = [
      () => json({}, { status: 429, headers: { 'retry-after': '3' } }),
      () => json({ error: { code: 'maxlag', info: 'Waiting for replicas' } }),
      () => json(queryBody),
    ];
    const fetchMock = vi.fn(async () => {
      starts.push(Date.now());
      return replies[starts.length - 1]();
    });
    const client = new WikiClient({ fetch: fetchMock as typeof fetch });
    const p = client.resolve('Equator');
    await vi.advanceTimersByTimeAsync(20_000);
    await expect(p).resolves.toMatchObject({ revid: 42 });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(starts[1] - starts[0]).toBeGreaterThanOrEqual(3000);
    expect(starts[2] - starts[1]).toBeGreaterThanOrEqual(5000);
  });

  it('gives up after 3 retries', async () => {
    const fetchMock = vi.fn(async () => json({}, { status: 429, headers: { 'retry-after': '1' } }));
    const client = new WikiClient({ fetch: fetchMock as typeof fetch });
    const p = client.resolve('Equator');
    const assertion = expect(p).rejects.toThrow(/429 after 4 attempts/);
    await vi.advanceTimersByTimeAsync(20_000);
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('rejects a missing page', async () => {
    const fetchMock = vi.fn(async () => json({ query: { pages: [{ title: 'Nope', missing: true }] } }));
    const client = new WikiClient({ fetch: fetchMock as typeof fetch });
    await expect(client.resolve('Nope')).rejects.toThrow(/not found/);
  });
});
