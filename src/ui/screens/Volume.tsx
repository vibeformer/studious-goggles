import { routes } from '../../app/router';
import { useContent, useStore } from '../../app/store';
import { StepHeading } from '../components/StepHeading';
import { GAME_LABEL } from '../games/plays';
import { NotFound } from './NotFound';

export function VolumeScreen({ chapterId }: { chapterId: string }) {
  const content = useContent();
  const { levels } = useStore().data;
  const ch = content.course.chapters.find((c) => c.id === chapterId);
  if (!ch) return <NotFound what="That volume" />;
  const done = ch.levels.filter((l) => levels[l.id]).length;
  return (
    <section class="volume-page" data-testid="volume-page">
      <StepHeading>
        Volume {ch.order}: {ch.title}
      </StepHeading>
      <p class="lead">
        {done} of {ch.levels.length} levels complete.
      </p>
      <ol class="levels">
        {ch.levels.map((l) => {
          const complete = !!levels[l.id];
          return (
            <li key={l.id} class={complete ? 'levels__item is-done' : 'levels__item'}>
              <a href={routes.level(l.id)} data-testid={`level-link-${l.id}`}>
                Level {l.order}: {content.lessons.get(l.id)?.title ?? l.title}
              </a>
              <span class="muted">
                {GAME_LABEL[l.gameType]} · {complete ? '✓ Complete' : 'Not started'}
              </span>
            </li>
          );
        })}
      </ol>
      <a class="btn btn--secondary" href={routes.home}>
        Back to the bookshelf
      </a>
    </section>
  );
}
