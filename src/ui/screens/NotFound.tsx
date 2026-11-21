import { routes } from '../../app/router';
import { StepHeading } from '../components/StepHeading';

export function NotFound({ what = 'That page' }: { what?: string }) {
  return (
    <section class="panel">
      <StepHeading>{what} isn't in the encyclopedia</StepHeading>
      <p>It may have moved to another shelf.</p>
      <a class="btn btn--primary" href={routes.home}>
        Back to the bookshelf
      </a>
    </section>
  );
}
