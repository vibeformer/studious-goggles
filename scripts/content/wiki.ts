/**
 * Wikipedia access for the lesson pipeline: a polite, serial API client and an HTML-to-text
 * converter. Only scripts/content/fetch-sources.ts uses the client; everything else reads
 * the committed cache in content/sources/.
 */

const API = 'https://en.wikipedia.org/w/api.php';

const DROP_TAGS = new Set(['style', 'script']);
const DROP_CLASSES: ReadonlyArray<readonly [tag: string | null, cls: string]> = [
  ['sup', 'reference'],
  ['span', 'mw-editsection'],
  ['ol', 'references'],
  [null, 'reflist'],
];
const BLOCK_TAGS = new Set([
  'p', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'br', 'tr', 'td', 'th', 'dd', 'dt', 'div', 'table', 'blockquote',
]);
const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', ndash: '\u2013', mdash: '\u2014',
  minus: '\u2212', hellip: '\u2026', lsquo: '\u2018', rsquo: '\u2019', ldquo: '\u201c', rdquo: '\u201d',
  thinsp: '\u2009', ensp: '\u2002', emsp: '\u2003', times: '\u00d7', deg: '\u00b0', middot: '\u00b7', shy: '',
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (m, body: string) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? m;
  });
}

function classesOf(attrs: string): string[] {
  const m = /\bclass\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs);
  return (m?.[1] ?? m?.[2] ?? m?.[3] ?? '').split(/\s+/).filter(Boolean);
}

function isDropped(tag: string, attrs: string): boolean {
  if (DROP_TAGS.has(tag)) return true;
  const cls = classesOf(attrs);
  return DROP_CLASSES.some(([t, c]) => (t === null || t === tag) && cls.includes(c));
}

/**
 * Converts MediaWiki parser HTML to plain text: drops styles, scripts, reference markers,
 * edit links, and reference lists; block tags become line breaks; inline tags vanish.
 */
export function htmlToText(html: string): string {
  const src = html.replace(/<!--[\s\S]*?-->/g, '');
  const tagRe = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g;
  let out = '';
  let last = 0;
  /** While skipping a dropped element: its tag name and nesting depth. */
  let skip: { tag: string; depth: number } | null = null;
  for (let m = tagRe.exec(src); m !== null; m = tagRe.exec(src)) {
    const [whole, slash, rawTag, attrs] = m;
    const tag = rawTag.toLowerCase();
    const closing = slash === '/';
    const selfClosing = !closing && (VOID_TAGS.has(tag) || attrs.trimEnd().endsWith('/'));
    if (!skip) out += src.slice(last, m.index);
    last = m.index + whole.length;
    if (skip) {
      if (tag === skip.tag && !selfClosing) skip.depth += closing ? -1 : 1;
      if (skip.depth === 0) skip = null;
      continue;
    }
    if (!closing && !selfClosing && isDropped(tag, attrs)) {
      skip = { tag, depth: 1 };
      continue;
    }
    if (BLOCK_TAGS.has(tag)) out += '\n';
  }
  if (!skip) out += src.slice(last);
  return decodeEntities(out)
    .split('\n')
    .map((line) => line.replace(/[^\S\n]+/g, ' ').trim())
    .filter((line) => line !== '')
    .join('\n');
}

export interface Revision {
  title: string;
  revid: number;
  timestamp: string;
}

export interface RevisionText {
  title: string;
  revid: number;
  text: string;
}

export interface WikiClientOptions {
  fetch?: typeof fetch;
  /** The MediaWiki API endpoint (default English Wikipedia). */
  api?: string;
  /** Optional contact appended to the User-Agent (WIKI_UA_CONTACT). */
  contact?: string;
  minGapMs?: number;
  maxRetries?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

export function userAgent(contact?: string): string {
  return `KnockAndKnowLessonBot/0.1 (Kiroween 2026 hackathon; low-volume cached fetches${contact ? `; ${contact}` : ''})`;
}

/** A serial MediaWiki API client: one request at a time, at least minGapMs apart, maxlag=5. */
export class WikiClient {
  private readonly fetchImpl: typeof fetch;
  private readonly api: string;
  private readonly ua: string;
  private readonly minGapMs: number;
  private readonly maxRetries: number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;
  private queue: Promise<unknown> = Promise.resolve();
  private lastDoneAt = Number.NEGATIVE_INFINITY;

  constructor(opts: WikiClientOptions = {}) {
    this.fetchImpl = opts.fetch ?? globalThis.fetch;
    this.api = opts.api ?? API;
    this.ua = userAgent(opts.contact);
    this.minGapMs = opts.minGapMs ?? 1000;
    this.maxRetries = opts.maxRetries ?? 3;
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.now = opts.now ?? Date.now;
  }

  /** The canonical title and current revision of a page, following redirects. */
  async resolve(title: string): Promise<Revision> {
    const data = (await this.get({
      action: 'query',
      prop: 'revisions',
      rvprop: 'ids|timestamp',
      titles: title,
      redirects: '1',
    })) as { query?: { pages?: Array<{ title: string; missing?: boolean; invalid?: boolean; revisions?: Array<{ revid: number; timestamp: string }> }> } };
    const page = data.query?.pages?.[0];
    const rev = page?.revisions?.[0];
    if (!page || page.missing || page.invalid || !rev) throw new Error(`Wikipedia page not found: ${title}`);
    return { title: page.title, revid: rev.revid, timestamp: rev.timestamp };
  }

  /** The rendered text of one pinned revision. */
  async fetchRevisionText(oldid: number): Promise<RevisionText> {
    const data = (await this.get({
      action: 'parse',
      oldid: String(oldid),
      prop: 'text|revid',
      disableeditsection: '1',
      disablelimitreport: '1',
    })) as { parse?: { title: string; revid: number; text: string } };
    if (!data.parse) throw new Error(`Wikipedia revision not found: ${oldid}`);
    return { title: data.parse.title, revid: data.parse.revid, text: htmlToText(data.parse.text) };
  }

  /** One API GET (maxlag=5, formatversion=2, JSON), queued behind earlier requests. */
  get(params: Record<string, string>): Promise<unknown> {
    const url = new URL(this.api);
    for (const [k, v] of Object.entries({ ...params, maxlag: '5', formatversion: '2', format: 'json' })) url.searchParams.set(k, v);
    return this.enqueue(() => this.send(url, true));
  }

  /** Downloads a file (for example a Commons thumbnail) with the same pacing and User-Agent. */
  download(url: string): Promise<{ bytes: Uint8Array; contentType: string }> {
    return this.enqueue(() => this.send(new URL(url), false)) as Promise<{ bytes: Uint8Array; contentType: string }>;
  }

  private enqueue(task: () => Promise<unknown>): Promise<unknown> {
    const run = this.queue.then(task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async send(url: URL, asJson: boolean): Promise<unknown> {
    for (let attempt = 0; ; attempt++) {
      const wait = this.lastDoneAt + this.minGapMs - this.now();
      if (wait > 0) await this.sleep(wait);
      let res: Response;
      try {
        res = await this.fetchImpl(url, { headers: { 'User-Agent': this.ua, 'Api-User-Agent': this.ua } });
      } finally {
        this.lastDoneAt = this.now();
      }
      const retryAfter = Number(res.headers.get('retry-after'));
      const backoffMs = (Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 5) * 1000;
      if (res.status === 429 || res.status === 503) {
        if (attempt < this.maxRetries) {
          await this.sleep(backoffMs);
          continue;
        }
        throw new Error(`Wikipedia API HTTP ${res.status} after ${attempt + 1} attempts`);
      }
      if (!res.ok) throw new Error(`Wikipedia API HTTP ${res.status}`);
      if (!asJson) return { bytes: new Uint8Array(await res.arrayBuffer()), contentType: res.headers.get('content-type') ?? '' };
      const body = (await res.json()) as { error?: { code?: string; info?: string } };
      if (body.error?.code === 'maxlag') {
        if (attempt < this.maxRetries) {
          await this.sleep(backoffMs);
          continue;
        }
        throw new Error(`Wikipedia API maxlag after ${attempt + 1} attempts`);
      }
      if (body.error) throw new Error(`Wikipedia API error ${body.error.code}: ${body.error.info}`);
      return body;
    }
  }
}
