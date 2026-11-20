/**
 * The single source of the content shapes. Scripts validate with these schemas;
 * the app imports only the types (`import type`), so zod never ships to the browser.
 * Cross-field rules (answer in options, cited claims exist, quotes match sources) live in factcheck.ts.
 */
import { z } from 'zod';

export const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const SlugSchema = z.string().regex(SLUG_RE, 'must be a lowercase-hyphen slug');

export const GAME_TYPES = ['map', 'timeline', 'connections', 'recall'] as const;
export const GameTypeSchema = z.enum(GAME_TYPES);
export type GameType = z.infer<typeof GameTypeSchema>;

export const INTERESTS = ['geography', 'history', 'technology', 'science', 'numbers', 'culture'] as const;
export const InterestSchema = z.enum(INTERESTS);
export type Interest = z.infer<typeof InterestSchema>;

const text = z.string().min(1);

export const CitationSchema = z.strictObject({
  article: text,
  oldid: z.number().int().positive(),
  url: text,
  quote: z.string().min(20).max(300),
});
export type Citation = z.infer<typeof CitationSchema>;

export const ClaimSchema = z.strictObject({
  id: SlugSchema,
  text,
  citation: CitationSchema,
});
export type Claim = z.infer<typeof ClaimSchema>;

export const TextBlockSchema = z.strictObject({
  text: text.max(600),
  claimIds: z.array(text).min(1),
});
export type TextBlock = z.infer<typeof TextBlockSchema>;

export const UseItSchema = TextBlockSchema.extend({ text: text.max(200) });

/**
 * A self-hosted public-domain or CC0 artwork from Wikimedia Commons, shown with a learn block.
 * `file` is a name under public/art/commons/. Empty alt or credit fields are fact-check errors.
 */
export const ImageSchema = z.strictObject({
  file: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*\.(jpg|webp)$/, 'must be a slug file name ending .jpg or .webp'),
  alt: z.string(),
  credit: z.strictObject({
    title: z.string(),
    artist: z.string(),
    date: z.string(),
    license: z.string(),
    commonsUrl: z.string(),
  }),
});
export type Image = z.infer<typeof ImageSchema>;

export const LearnBlockSchema = TextBlockSchema.extend({ image: ImageSchema.optional() });
export type LearnBlock = z.infer<typeof LearnBlockSchema>;

export const RecallSchema = z.strictObject({
  question: text,
  answer: text,
  options: z.array(text).min(3).max(5),
  /** When present, the recall question is a fill-in. */
  acceptable: z.array(text).optional(),
});
export type Recall = z.infer<typeof RecallSchema>;

export const TimelineSchema = z.strictObject({
  event: text,
  /** Negative years are BCE. */
  year: z.number().int(),
  yearLabel: text.optional(),
});

export const MapSchema = z.strictObject({
  prompt: text,
  featureId: text,
  candidates: z.array(text).min(3).max(6),
});

export const ConnectionSchema = z.strictObject({
  group: text,
  item: text,
});

export const FactSchema = z.strictObject({
  id: SlugSchema,
  claimIds: z.array(text).min(1),
  recall: RecallSchema,
  timeline: TimelineSchema.optional(),
  map: MapSchema.optional(),
  connection: ConnectionSchema.optional(),
});
export type Fact = z.infer<typeof FactSchema>;

/** A question for the daily knock; the lesson answers it through the facts citing `claimId`. */
export const TeaserSchema = z.strictObject({
  question: text.max(120),
  claimId: SlugSchema,
});
export type Teaser = z.infer<typeof TeaserSchema>;

export const RECOMMEND_KINDS = ['film', 'book', 'poem', 'play', 'painting'] as const;
export type RecommendKind = (typeof RECOMMEND_KINDS)[number];

/** A "watch it / read it / see it" prompt: a spoiler-free question to keep in mind. */
export const RecommendSchema = z.strictObject({
  kind: z.enum(RECOMMEND_KINDS),
  title: text,
  prompt: text.max(160),
  claimIds: z.array(SlugSchema).min(1),
});
export type Recommend = z.infer<typeof RecommendSchema>;

export const LessonSchema = z.strictObject({
  schemaVersion: z.literal(1),
  id: SlugSchema,
  chapterId: SlugSchema,
  order: z.number().int().positive(),
  title: text,
  reviewed: z.boolean(),
  interests: z.array(InterestSchema),
  /** Salesman patter only; no factual claims. */
  host: z.strictObject({ intro: text, outro: text }),
  learn: z.array(LearnBlockSchema).min(1).max(4),
  whyItMatters: TextBlockSchema,
  useIt: UseItSchema,
  play: z.strictObject({ type: GameTypeSchema, prompt: text, factIds: z.array(text) }),
  facts: z.array(FactSchema).min(3).max(8),
  claims: z.array(ClaimSchema),
  teaser: TeaserSchema.optional(),
  recommend: RecommendSchema.optional(),
});
export type Lesson = z.infer<typeof LessonSchema>;

export const LevelMetaSchema = z.strictObject({
  id: SlugSchema,
  order: z.number().int().positive(),
  title: text,
  gameType: GameTypeSchema,
  suggestedArticles: z.array(text),
});
export type LevelMeta = z.infer<typeof LevelMetaSchema>;

export const ChapterSchema = z.strictObject({
  id: SlugSchema,
  order: z.number().int().positive(),
  title: text,
  spineTitle: text,
  interests: z.array(InterestSchema),
  stretch: z.boolean(),
  levels: z.array(LevelMetaSchema),
});
export type Chapter = z.infer<typeof ChapterSchema>;

export const CourseSchema = z.strictObject({
  schemaVersion: z.literal(1),
  id: z.literal('world-foundations'),
  title: text,
  chapters: z.array(ChapterSchema),
});
export type Course = z.infer<typeof CourseSchema>;

/** The Wikimedia Commons file page for a title such as "File:Mona Lisa.jpg". */
export function commonsFileUrl(fileTitle: string): string {
  const name = fileTitle.replace(/^File:/, '').replaceAll(' ', '_');
  return `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(name)}`;
}

/** The citation URL for a pinned Wikipedia revision. */
export function citationUrl(article: string, oldid: number): string {
  return `https://en.wikipedia.org/w/index.php?title=${encodeURIComponent(article.replaceAll(' ', '_'))}&oldid=${oldid}`;
}
