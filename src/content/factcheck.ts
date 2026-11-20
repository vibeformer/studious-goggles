/**
 * The automated fact-check (plan D6). Pure: every input is passed in, nothing is fetched or read.
 * scripts/content/factcheck.ts loads the committed files and prints the issues;
 * scripts/content/build-packs.ts refuses to build when any error remains.
 */
import { normalizeAnswer } from '../engine/answer';
import { IP_TERMS, TONE_TERMS } from './guard-terms';
import { normalize, optionKey, quoteFound } from './normalize';
import { CourseSchema, LessonSchema, citationUrl, type Course, type Fact, type GameType, type Lesson } from './schema';

export type IssueCode =
  | 'schema'
  | 'duplicate-id'
  | 'level-not-in-course'
  | 'game-type-mismatch'
  | 'uncited-block'
  | 'unknown-claim'
  | 'missing-source'
  | 'article-mismatch'
  | 'bad-url'
  | 'quote-length'
  | 'quote-not-found'
  | 'answer-not-in-options'
  | 'duplicate-option'
  | 'option-count'
  | 'acceptable-collides'
  | 'fact-needs-alternate'
  | 'timeline-insufficient'
  | 'connections-insufficient'
  | 'map-unknown-feature'
  | 'map-target-not-candidate'
  | 'play-must-cover-all-facts'
  | 'play-missing-representation'
  | 'play-count'
  | 'banned-word'
  | 'ip-term'
  | 'teaser-not-question'
  | 'teaser-unanswered'
  | 'teaser-reveals-answer'
  | 'recommend-not-question'
  | 'recommend-title-uncited'
  | 'image-missing-file'
  | 'image-empty-alt'
  | 'image-license'
  | 'image-bad-url'
  | 'image-credit-empty'
  | 'chapter-incomplete';

export interface Issue {
  level: 'error' | 'warning';
  code: IssueCode;
  lessonId?: string;
  /** The lesson file (or content/course.json) the issue belongs to. */
  file?: string;
  /** Where in the document, for example `facts[2].recall.options`. */
  path: string;
  message: string;
}

export interface SourcePin {
  oldid: number;
  url: string;
  fetchedAt: string;
  chars: number;
  license: string;
}
/** content/sources/sources.json: canonical title → pinned revision. */
export type SourcesIndex = Record<string, SourcePin>;

/** One self-hosted Commons image, as recorded by `npm run content:image`. */
export interface CommonsEntry {
  commonsTitle: string;
  commonsUrl: string;
  title: string;
  artist: string;
  date: string;
  license: string;
  width: number;
  height: number;
  bytes: number;
  mime: string;
  fetchedAt: string;
}
/** content/sources/commons.json: file name under public/art/commons/ → Commons metadata. */
export type CommonsIndex = Record<string, CommonsEntry>;

/** Public-domain and CC0 license tags accepted for lesson images. */
export const IMAGE_LICENSE_RE = /^(PD-Art|PD-old(-[A-Za-z0-9-]+)?|PD-US-expired|Public domain|CC0)$/;
export const isAllowedImageLicense = (license: string): boolean => IMAGE_LICENSE_RE.test(license.trim());
export const COMMONS_FILE_URL_RE = /^https:\/\/commons\.wikimedia\.org\/wiki\/File:[^/?#\s]+$/;

export interface CourseInput {
  course: unknown;
  lessons: readonly { file: string; data: unknown }[];
  sources: SourcesIndex;
  /** Cached revision text (content/sources/enwiki/<oldid>.txt) by oldid. */
  sourceTexts: ReadonlyMap<number, string>;
  /** content/map-index.json. */
  mapIndex: readonly { id: string }[];
  /** content/sources/commons.json (default empty). */
  commons?: CommonsIndex;
  /** File names present in public/art/commons/ (default empty). */
  imageFiles?: ReadonlySet<string>;
  courseFile?: string;
}

type PathPart = string | number;

export const formatPath = (parts: readonly PathPart[]): string =>
  parts.reduce<string>((acc, p) => (typeof p === 'number' ? `${acc}[${p}]` : acc ? `${acc}.${p}` : p), '');

/** Maps a zod issue in a lesson to the specific D6 code where one exists. */
function zodCode(path: readonly PathPart[], zcode: string): IssueCode {
  const p = path.map((x) => (typeof x === 'number' ? '#' : x)).join('/');
  if (p === 'learn/#/claimIds' || p === 'whyItMatters/claimIds' || p === 'useIt/claimIds') return 'uncited-block';
  const sizing = zcode === 'too_small' || zcode === 'too_big';
  if (sizing && (p === 'facts/#/recall/options' || p === 'facts/#/map/candidates')) return 'option-count';
  if (sizing && p === 'claims/#/citation/quote') return 'quote-length';
  return 'schema';
}

/** Visits every string in a value with its path. */
function eachString(value: unknown, path: PathPart[], visit: (s: string, path: PathPart[]) => void): void {
  if (typeof value === 'string') visit(value, path);
  else if (Array.isArray(value)) value.forEach((v, i) => eachString(v, [...path, i], visit));
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) eachString(v, [...path, k], visit);
}

const PLAY_RANGE: Record<Exclude<GameType, 'connections'>, [number, number]> = {
  recall: [3, 5],
  timeline: [4, 6],
  map: [3, 5],
};

const hasRepresentation = (f: Fact, type: GameType): boolean =>
  type === 'recall' ? true : type === 'timeline' ? !!f.timeline : type === 'map' ? !!f.map : !!f.connection;

/** True when `needle` appears in `hay` as whole words, after answer normalization. */
function containsWords(hay: string, needle: string): boolean {
  const n = normalizeAnswer(needle);
  return n !== '' && ` ${normalizeAnswer(hay)} `.includes(` ${n} `);
}

export function validateCourse(input: CourseInput): Issue[] {
  const issues: Issue[] = [];
  const courseFile = input.courseFile ?? 'content/course.json';

  const parsedCourse = CourseSchema.safeParse(input.course);
  if (!parsedCourse.success) {
    for (const zi of parsedCourse.error.issues) {
      issues.push({ level: 'error', code: 'schema', file: courseFile, path: formatPath(zi.path as PathPart[]), message: zi.message });
    }
    return issues;
  }
  const course: Course = parsedCourse.data;

  // Course-level ids and text.
  const levels = new Map<string, { chapterId: string; order: number; gameType: GameType }>();
  const chapterIds = new Set<string>();
  course.chapters.forEach((ch, ci) => {
    if (chapterIds.has(ch.id)) {
      issues.push({ level: 'error', code: 'duplicate-id', file: courseFile, path: `chapters[${ci}].id`, message: `Chapter id "${ch.id}" is used twice` });
    }
    chapterIds.add(ch.id);
    ch.levels.forEach((lv, li) => {
      if (levels.has(lv.id)) {
        issues.push({ level: 'error', code: 'duplicate-id', file: courseFile, path: `chapters[${ci}].levels[${li}].id`, message: `Level id "${lv.id}" is used twice` });
      }
      levels.set(lv.id, { chapterId: ch.id, order: lv.order, gameType: lv.gameType });
    });
  });
  eachString(course, [], (s, path) => {
    for (const re of IP_TERMS) {
      const m = re.exec(s);
      if (m) issues.push({ level: 'error', code: 'ip-term', file: courseFile, path: formatPath(path), message: `Third-party mark "${m[0]}"` });
    }
    const t = TONE_TERMS.exec(s);
    if (t) issues.push({ level: 'error', code: 'banned-word', file: courseFile, path: formatPath(path), message: `Banned word "${t[0]}"` });
  });

  const titleByOldid = new Map<number, string>();
  for (const [title, pin] of Object.entries(input.sources)) titleByOldid.set(pin.oldid, title);
  const normalizedTexts = new Map<number, string>();
  const sourceText = (oldid: number): string | undefined => {
    if (!normalizedTexts.has(oldid)) {
      const raw = input.sourceTexts.get(oldid);
      if (raw === undefined) return undefined;
      normalizedTexts.set(oldid, normalize(raw));
    }
    return normalizedTexts.get(oldid);
  };
  const mapIds = new Set(input.mapIndex.map((m) => m.id));
  const commons = input.commons ?? {};
  const imageFiles = input.imageFiles ?? new Set<string>();

  const seenLessons = new Set<string>();
  const seenFacts = new Set<string>();
  const seenClaims = new Set<string>();
  const authored = new Map<string, Set<string>>(); // chapterId → level ids with a valid lesson

  for (const { file, data } of input.lessons) {
    const parsed = LessonSchema.safeParse(data);
    const rawId = data && typeof data === 'object' && typeof (data as { id?: unknown }).id === 'string' ? (data as { id: string }).id : undefined;
    if (!parsed.success) {
      for (const zi of parsed.error.issues) {
        const path = zi.path as PathPart[];
        issues.push({ level: 'error', code: zodCode(path, zi.code), lessonId: rawId, file, path: formatPath(path), message: zi.message });
      }
      continue;
    }
    issues.push(...checkLesson(parsed.data, file));
  }

  function checkLesson(lesson: Lesson, file: string): Issue[] {
    const out: Issue[] = [];
    const err = (code: IssueCode, path: string, message: string) => out.push({ level: 'error', code, lessonId: lesson.id, file, path, message });

    // Ids across the course.
    if (seenLessons.has(lesson.id)) err('duplicate-id', 'id', `Lesson id "${lesson.id}" is used twice`);
    seenLessons.add(lesson.id);
    lesson.facts.forEach((f, i) => {
      if (seenFacts.has(f.id)) err('duplicate-id', `facts[${i}].id`, `Fact id "${f.id}" is used twice`);
      seenFacts.add(f.id);
    });
    lesson.claims.forEach((c, i) => {
      if (seenClaims.has(c.id)) err('duplicate-id', `claims[${i}].id`, `Claim id "${c.id}" is used twice`);
      seenClaims.add(c.id);
    });

    // Place in the course.
    const level = levels.get(lesson.id);
    if (!level || level.chapterId !== lesson.chapterId || level.order !== lesson.order) {
      err(
        'level-not-in-course',
        'id',
        level
          ? `course.json has ${lesson.id} in chapter "${level.chapterId}" at order ${level.order}, not "${lesson.chapterId}" at ${lesson.order}`
          : `No level "${lesson.id}" in course.json`,
      );
    } else {
      if (lesson.play.type !== level.gameType) {
        err('game-type-mismatch', 'play.type', `play.type is "${lesson.play.type}" but course.json says "${level.gameType}"`);
      }
      const set = authored.get(level.chapterId) ?? new Set<string>();
      set.add(lesson.id);
      authored.set(level.chapterId, set);
    }

    // Claim references.
    const claims = new Map(lesson.claims.map((c) => [c.id, c]));
    const refs: Array<[string, readonly string[]]> = [
      ...lesson.learn.map((b, i): [string, string[]] => [`learn[${i}].claimIds`, b.claimIds]),
      ['whyItMatters.claimIds', lesson.whyItMatters.claimIds],
      ['useIt.claimIds', lesson.useIt.claimIds],
      ...lesson.facts.map((f, i): [string, string[]] => [`facts[${i}].claimIds`, f.claimIds]),
    ];
    if (lesson.teaser) refs.push(['teaser.claimId', [lesson.teaser.claimId]]);
    if (lesson.recommend) refs.push(['recommend.claimIds', lesson.recommend.claimIds]);
    for (const [path, ids] of refs) {
      if (ids.length === 0) err('uncited-block', path, 'The block cites no claims');
      for (const id of ids) if (!claims.has(id)) err('unknown-claim', path, `Unknown claim "${id}"`);
    }

    // Citations against the pinned cache.
    lesson.claims.forEach((c, i) => {
      const { article, oldid, url, quote } = c.citation;
      const at = `claims[${i}].citation`;
      const pinned = titleByOldid.get(oldid);
      const text = sourceText(oldid);
      if (pinned === undefined || text === undefined) {
        err('missing-source', `${at}.oldid`, `oldid ${oldid} is not in the cache; run npm run content:fetch -- "${article}"`);
      } else if (pinned !== article) {
        err('article-mismatch', `${at}.article`, `oldid ${oldid} is pinned as "${pinned}", not "${article}"`);
      }
      if (url !== citationUrl(article, oldid)) err('bad-url', `${at}.url`, `Expected ${citationUrl(article, oldid)}`);
      if (text !== undefined && !quoteFound(quote, text)) {
        err('quote-not-found', `${at}.quote`, `Quote not found in revision ${oldid}: "${quote.slice(0, 60)}…"`);
      }
    });

    // Facts.
    lesson.facts.forEach((f, i) => {
      const at = `facts[${i}]`;
      const keys = f.recall.options.map(optionKey);
      if (!keys.includes(optionKey(f.recall.answer))) err('answer-not-in-options', `${at}.recall.answer`, `"${f.recall.answer}" is not an option`);
      if (new Set(keys).size !== keys.length) err('duplicate-option', `${at}.recall.options`, 'Options repeat after normalization');
      const wrong = f.recall.options.filter((o) => optionKey(o) !== optionKey(f.recall.answer));
      for (const a of f.recall.acceptable ?? []) {
        const hit = wrong.find((o) => normalizeAnswer(o) === normalizeAnswer(a));
        if (hit !== undefined) err('acceptable-collides', `${at}.recall.acceptable`, `"${a}" also matches the wrong option "${hit}"`);
      }
      if (!f.timeline && !f.map && !f.connection) {
        err('fact-needs-alternate', at, 'A fact needs timeline, map, or connection as well as recall');
      }
      if (f.map) {
        const cand = f.map.candidates.map(optionKey);
        if (new Set(cand).size !== cand.length) err('duplicate-option', `${at}.map.candidates`, 'Candidates repeat');
        for (const id of [f.map.featureId, ...f.map.candidates]) {
          if (!mapIds.has(id)) err('map-unknown-feature', `${at}.map`, `"${id}" is not in content/map-index.json`);
        }
        if (!f.map.candidates.includes(f.map.featureId)) err('map-target-not-candidate', `${at}.map.featureId`, `"${f.map.featureId}" is not a candidate`);
      }
    });

    // Lesson-wide game rules.
    const timeline = lesson.facts.filter((f) => f.timeline);
    if (timeline.length > 0) {
      const years = new Set(timeline.map((f) => f.timeline!.year));
      if (timeline.length < 3 || years.size !== timeline.length) {
        err('timeline-insufficient', 'facts', `Needs at least 3 timeline facts with distinct years (has ${timeline.length}, ${years.size} distinct)`);
      }
    }
    const groupSize = (facts: readonly Fact[]) => {
      const m = new Map<string, number>();
      for (const f of facts) if (f.connection) m.set(f.connection.group, (m.get(f.connection.group) ?? 0) + 1);
      return m;
    };
    const groups = groupSize(lesson.facts);
    if (groups.size > 0 && [...groups.values()].filter((n) => n >= 2).length < 2) {
      err('connections-insufficient', 'facts', 'Needs at least 2 connection groups with at least 2 items each');
    }

    // Play.
    const factById = new Map(lesson.facts.map((f) => [f.id, f]));
    const playIds = lesson.play.factIds;
    const covers = new Set(playIds).size === playIds.length && playIds.length === lesson.facts.length && playIds.every((id) => factById.has(id));
    if (!covers) err('play-must-cover-all-facts', 'play.factIds', 'play.factIds must list every fact id exactly once');
    const playFacts = playIds.map((id) => factById.get(id)).filter((f): f is Fact => f !== undefined);
    for (const f of playFacts) {
      if (!hasRepresentation(f, lesson.play.type)) {
        err('play-missing-representation', 'play.factIds', `Fact "${f.id}" has no ${lesson.play.type} representation`);
      }
    }
    const usable = playFacts.filter((f) => hasRepresentation(f, lesson.play.type));
    if (lesson.play.type === 'connections') {
      const g = groupSize(usable);
      if (usable.length < 4 || usable.length > 9 || g.size < 2 || g.size > 3) {
        err('play-count', 'play.factIds', `connections needs 4-9 items in 2-3 groups (has ${usable.length} in ${g.size})`);
      }
    } else {
      const [min, max] = PLAY_RANGE[lesson.play.type];
      if (usable.length < min || usable.length > max) err('play-count', 'play.factIds', `${lesson.play.type} needs ${min}-${max} facts (has ${usable.length})`);
    }

    // Teaser and recommendation.
    if (lesson.teaser) {
      const { question, claimId } = lesson.teaser;
      if (!question.trim().endsWith('?')) err('teaser-not-question', 'teaser.question', 'The teaser must end with "?"');
      const answering = lesson.facts.filter((f) => f.claimIds.includes(claimId));
      if (answering.length === 0) err('teaser-unanswered', 'teaser.claimId', `No fact cites "${claimId}", so the lesson never answers the teaser`);
      for (const f of answering) {
        for (const a of [f.recall.answer, ...(f.recall.acceptable ?? [])]) {
          if (containsWords(question, a)) err('teaser-reveals-answer', 'teaser.question', `The teaser contains its answer "${a}"`);
        }
      }
    }
    if (lesson.recommend) {
      const { prompt, title, claimIds } = lesson.recommend;
      if (!prompt.trim().endsWith('?')) err('recommend-not-question', 'recommend.prompt', 'The prompt must be a question ending with "?"');
      const named = claimIds.some((id) => {
        const c = claims.get(id);
        return c !== undefined && normalize(c.citation.quote).toLowerCase().includes(normalize(title).toLowerCase());
      });
      if (!named) err('recommend-title-uncited', 'recommend.title', `No cited quote names "${title}"`);
    }

    // Images (public domain or CC0, self-hosted, credited).
    lesson.learn.forEach((block, i) => {
      const image = block.image;
      if (!image) return;
      const at = `learn[${i}].image`;
      const { credit } = image;
      for (const key of ['title', 'artist', 'date', 'license', 'commonsUrl'] as const) {
        if (credit[key].trim() === '') err('image-credit-empty', `${at}.credit.${key}`, `credit.${key} is empty`);
      }
      if (image.alt.trim() === '') err('image-empty-alt', `${at}.alt`, 'Images need meaningful alt text');
      const entry = commons[image.file];
      if (!entry || !imageFiles.has(image.file)) {
        err('image-missing-file', `${at}.file`, `${image.file} is not in public/art/commons/ and content/sources/commons.json; run npm run content:image`);
      }
      if (credit.license.trim() !== '') {
        if (!isAllowedImageLicense(credit.license)) err('image-license', `${at}.credit.license`, `"${credit.license}" is not public domain or CC0`);
        else if (entry && entry.license !== credit.license) err('image-license', `${at}.credit.license`, `commons.json records "${entry.license}"`);
      }
      if (entry && !isAllowedImageLicense(entry.license)) err('image-license', `${at}.file`, `commons.json records the license "${entry.license}"`);
      if (credit.commonsUrl.trim() !== '') {
        if (!COMMONS_FILE_URL_RE.test(credit.commonsUrl)) err('image-bad-url', `${at}.credit.commonsUrl`, 'Must be a https://commons.wikimedia.org/wiki/File: page');
        else if (entry && entry.commonsUrl !== credit.commonsUrl) err('image-bad-url', `${at}.credit.commonsUrl`, `commons.json records ${entry.commonsUrl}`);
      }
    });

    // Wording.
    eachString(lesson, [], (s, path) => {
      const p = formatPath(path);
      for (const re of IP_TERMS) {
        const m = re.exec(s);
        if (m) err('ip-term', p, `Third-party mark "${m[0]}"`);
      }
      if (/\.citation\.quote$/.test(p)) return;
      const t = TONE_TERMS.exec(s);
      if (t) err('banned-word', p, `Banned word "${t[0]}"`);
    });
    return out;
  }

  course.chapters.forEach((ch, ci) => {
    const done = authored.get(ch.id)?.size ?? 0;
    if (done < ch.levels.length) {
      issues.push({
        level: 'warning',
        code: 'chapter-incomplete',
        file: courseFile,
        path: `chapters[${ci}]`,
        message: `Chapter "${ch.id}" has ${done} of ${ch.levels.length} lessons; the pack builder skips it`,
      });
    }
  });

  return issues;
}

/** The ids of chapters whose every level has a lesson that passed the schema. */
export function completeChapterIds(course: Course, lessons: readonly Lesson[]): Set<string> {
  const ids = new Set(lessons.map((l) => `${l.chapterId}/${l.id}`));
  return new Set(course.chapters.filter((ch) => ch.levels.length > 0 && ch.levels.every((lv) => ids.has(`${ch.id}/${lv.id}`))).map((ch) => ch.id));
}
