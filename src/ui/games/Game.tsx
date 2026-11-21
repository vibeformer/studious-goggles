import type { Image } from '../../content/schema';
import type { PerFact, Round } from '../../engine/rounds';
import { ConnectionsGame } from './ConnectionsGame';
import { MapGame } from './MapGame';
import { RecallGame } from './RecallGame';
import { TimelineGame } from './TimelineGame';

/** Renders the game for a round. */
export function Game({ round, onDone, image }: { round: Round; onDone: (p: PerFact) => void; image?: Image }) {
  switch (round.type) {
    case 'recall':
      return <RecallGame round={round} onDone={onDone} image={image} />;
    case 'timeline':
      return <TimelineGame round={round} onDone={onDone} />;
    case 'connections':
      return <ConnectionsGame round={round} onDone={onDone} />;
    case 'map':
      return <MapGame round={round} onDone={onDone} />;
  }
}
