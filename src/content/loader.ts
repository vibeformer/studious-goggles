/**
 * Loads the static content packs built by `npm run content:build` (public/packs/).
 * Uses BASE_URL, never a page-relative path, because the app lives under app/.
 */
import type { GameType, Interest, Lesson } from './schema';

export interface PackLevel {
  id: string;
  order: number;
  title: string;
  gameType: GameType;
}

export interface PackChapter {
  id: string;
  order: number;
  title: string;
  spineTitle: string;
  interests: Interest[];
  stretch: boolean;
  levels: PackLevel[];
}

/** public/packs/course.json: only chapters whose every level is authored. */
export interface CoursePack {
  schemaVersion: 1;
  courseId: string;
  title: string;
  /** sha256 of course.json and the lesson files. */
  version: string;
  chapters: PackChapter[];
}

/** public/packs/<chapterId>.json. */
export interface ChapterPack {
  chapterId: string;
  lessons: Lesson[];
}

export const PACKS = import.meta.env.BASE_URL + 'packs/';
/** Self-hosted public-domain artworks (public/art/commons/). */
export const ART = import.meta.env.BASE_URL + 'art/commons/';

export const imageUrl = (file: string): string => ART + file;

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load ${url} (HTTP ${res.status})`);
  return (await res.json()) as T;
}

export function loadCourse(): Promise<CoursePack> {
  return getJson<CoursePack>(`${PACKS}course.json`);
}

export function loadChapter(id: string): Promise<ChapterPack> {
  return getJson<ChapterPack>(`${PACKS}${encodeURIComponent(id)}.json`);
}
