import { useEffect, useState } from 'preact/hooks';
import { allImages, lessonSources } from '../../app/content';
import { useContent } from '../../app/store';
import { brand } from '../../config/brand';
import { LessonImage } from '../components/LessonImage';
import { LICENSE_URL } from '../components/labels';
import { StepHeading } from '../components/StepHeading';
import { loadWorldMap } from '../games/mapData';

const MAP_CREDIT = 'Made with Natural Earth (public domain), via world-atlas (ISC)';

/** Every source per lesson, the licences, the artwork credits, and the map credit. */
export function CreditsScreen() {
  const content = useContent();
  const [mapCredit, setMapCredit] = useState(MAP_CREDIT);
  useEffect(() => {
    loadWorldMap().then(
      (m) => setMapCredit(m.attribution),
      () => undefined,
    );
  }, []);
  const images = allImages(content);
  return (
    <section class="credits" data-testid="credits">
      <StepHeading>Credits and sources</StepHeading>
      <p class="lead">
        Lesson text is adapted from Wikipedia and shared under{' '}
        <a href={LICENSE_URL} target="_blank" rel="noopener noreferrer">
          CC BY-SA 4.0
        </a>
        . Every fact links to the exact revision it was checked against.
      </p>

      {content.chapters.map((pack) => {
        const ch = content.course.chapters.find((c) => c.id === pack.chapterId);
        return (
          <section class="card" key={pack.chapterId} aria-labelledby={`credits-${pack.chapterId}`}>
            <h2 id={`credits-${pack.chapterId}`}>
              Volume {ch?.order}: {ch?.title}
            </h2>
            <ul class="credit-list">
              {pack.lessons.map((l) => (
                <li key={l.id}>
                  <strong>{l.title}</strong>:{' '}
                  {lessonSources(l).map((s, i) => (
                    <span key={s.url}>
                      {i > 0 && ', '}
                      <a href={s.url} target="_blank" rel="noopener noreferrer">
                        {s.article} (revision {s.oldid})
                      </a>
                    </span>
                  ))}
                  <span class="muted"> · Human review: {l.reviewed ? 'complete' : 'pending'}</span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      {images.length > 0 && (
        <section class="card" aria-labelledby="credits-art" data-testid="credits-images">
          <h2 id="credits-art">Artworks</h2>
          <p>Public-domain works from Wikimedia Commons, stored with the app.</p>
          <ul class="credit-list credit-list--art">
            {images.map(({ lesson, image }) => (
              <li key={`${lesson.id}-${image.file}`}>
                <LessonImage image={image} />
                <span class="muted">Shown in “{lesson.title}”</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section class="card" aria-labelledby="credits-other">
        <h2 id="credits-other">Everything else</h2>
        <ul class="credit-list">
          <li>Map: {mapCredit}.</li>
          <li>
            {brand.hostName} and all other art: original drawings made for {brand.productName}.
          </li>
          <li>App code: MIT licence. No fonts, trackers, or scripts from anywhere else.</li>
        </ul>
      </section>
    </section>
  );
}
