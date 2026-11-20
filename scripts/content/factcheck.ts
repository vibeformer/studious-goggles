/**
 * Offline fact-check of the whole course (plan D6).
 *
 *   npm run factcheck                                        # everything
 *   npm run factcheck -- content/lessons/maps/maps-01.json   # limit the output to these files
 *
 * Exits 1 when any shown issue is an error. Reads only the committed cache; never fetches.
 */
import { relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { validateCourse, type Issue } from '../../src/content/factcheck.ts';
import { loadContent } from './load.ts';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

export interface FactcheckResult {
  issues: Issue[];
  shown: Issue[];
  errors: number;
  warnings: number;
  lessons: number;
}

export function runFactcheck(root: string, fileArgs: readonly string[] = []): FactcheckResult {
  const { input, loadIssues } = loadContent(root);
  const issues = [...loadIssues, ...validateCourse(input)];
  const only = new Set(fileArgs.map((f) => relative(root, resolve(root, f)).split(sep).join('/')));
  const courseFile = input.courseFile ?? 'content/course.json';
  const shown =
    only.size === 0
      ? issues
      : issues.filter((i) => (i.file !== undefined && only.has(i.file)) || (i.file === courseFile && i.level === 'error'));
  return {
    issues,
    shown,
    errors: shown.filter((i) => i.level === 'error').length,
    warnings: shown.filter((i) => i.level === 'warning').length,
    lessons: input.lessons.length,
  };
}

export function formatIssues(issues: readonly Issue[]): string {
  const groups = new Map<string, Issue[]>();
  for (const i of issues) {
    const key = i.file ? `${i.file}${i.lessonId ? ` (${i.lessonId})` : ''}` : '(course)';
    groups.set(key, [...(groups.get(key) ?? []), i]);
  }
  const lines: string[] = [];
  for (const [key, list] of groups) {
    lines.push(key);
    for (const i of list) lines.push(`  ${i.level.padEnd(7)} ${i.code.padEnd(26)} ${i.path ? `${i.path}: ` : ''}${i.message}`);
  }
  return lines.join('\n');
}

function main(): void {
  const result = runFactcheck(ROOT, process.argv.slice(2));
  if (result.shown.length > 0) console.log(formatIssues(result.shown));
  console.log(`factcheck: ${result.errors} errors, ${result.warnings} warnings (${result.lessons} lessons checked)`);
  if (result.errors > 0) process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
