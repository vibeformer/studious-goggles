import { lessonSources } from '../../app/content';
import type { Lesson } from '../../content/schema';

/** Links to the pinned Wikipedia revisions behind some claims of a lesson. */
export function Sources({ lesson, claimIds, label = 'Source' }: { lesson: Lesson; claimIds?: readonly string[]; label?: string }) {
  const sources = lessonSources(lesson, claimIds);
  if (sources.length === 0) return null;
  return (
    <p class="sources">
      {sources.length > 1 ? `${label}s` : label}:{' '}
      {sources.map((s, i) => (
        <span key={s.url}>
          {i > 0 && ', '}
          <a href={s.url} target="_blank" rel="noopener noreferrer">
            {s.article} <span class="sr-only">(Wikipedia revision {s.oldid}, opens in a new tab)</span>
          </a>
        </span>
      ))}
    </p>
  );
}
