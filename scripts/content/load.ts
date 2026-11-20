/**
 * Reads the committed content into a fact-check input. Offline: only local files are read.
 * Shared by the fact-check CLI and the pack builder.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import type { CommonsIndex, CourseInput, Issue, SourcesIndex } from '../../src/content/factcheck.ts';

const toPosix = (p: string) => p.split(sep).join('/');

function readJson(file: string): unknown {
  return JSON.parse(readFileSync(file, 'utf8'));
}

function listJson(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const name of readdirSync(dir).sort()) {
    const abs = join(dir, name);
    if (statSync(abs).isDirectory()) out.push(...listJson(abs));
    else if (name.endsWith('.json')) out.push(abs);
  }
  return out;
}

export interface LoadedContent {
  input: CourseInput & { commons: CommonsIndex; imageFiles: Set<string> };
  /** Files that are not valid JSON. */
  loadIssues: Issue[];
}

export function loadContent(root: string): LoadedContent {
  const loadIssues: Issue[] = [];
  const at = (...p: string[]) => join(root, ...p);
  const tryJson = <T>(file: string, fallback: T): T => {
    if (!existsSync(file)) return fallback;
    try {
      return readJson(file) as T;
    } catch (e) {
      loadIssues.push({ level: 'error', code: 'schema', file: toPosix(relative(root, file)), path: '', message: `Invalid JSON: ${(e as Error).message}` });
      return fallback;
    }
  };

  const courseFile = at('content/course.json');
  const course = tryJson<unknown>(courseFile, undefined);
  const lessons: { file: string; data: unknown }[] = [];
  for (const abs of listJson(at('content/lessons'))) {
    const file = toPosix(relative(root, abs));
    const before = loadIssues.length;
    const data = tryJson<unknown>(abs, undefined);
    if (loadIssues.length === before) lessons.push({ file, data });
  }
  const sources = tryJson<SourcesIndex>(at('content/sources/sources.json'), {});
  const sourceTexts = new Map<number, string>();
  for (const pin of Object.values(sources)) {
    const txt = at('content/sources/enwiki', `${pin.oldid}.txt`);
    if (existsSync(txt)) sourceTexts.set(pin.oldid, readFileSync(txt, 'utf8'));
  }
  const mapIndex = tryJson<{ id: string }[]>(at('content/map-index.json'), []);
  const commons = tryJson<CommonsIndex>(at('content/sources/commons.json'), {});
  const artDir = at('public/art/commons');
  const imageFiles = new Set(existsSync(artDir) ? readdirSync(artDir).filter((n) => /\.(jpg|webp)$/.test(n)) : []);

  return {
    input: { course, lessons, sources, sourceTexts, mapIndex, commons, imageFiles, courseFile: toPosix(relative(root, courseFile)) },
    loadIssues,
  };
}
