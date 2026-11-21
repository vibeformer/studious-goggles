import { useState } from 'preact/hooks';
import { gradeConnections, type ConnectionsRound, type PerFact } from '../../engine/rounds';
import { LiveRegion } from '../components/LiveRegion';
import { GameFrame, outcome, type Outcome } from './GameFrame';

/** Select an item (a toggle button), then a group bucket. Each placed item has a Remove button. */
export function ConnectionsGame({ round, onDone }: { round: ConnectionsRound; onDone: (p: PerFact) => void }) {
  const [selected, setSelected] = useState<string | null>(null);
  const [placement, setPlacement] = useState<Record<string, string>>({});
  const [said, setSaid] = useState('');
  const [notice, setNotice] = useState('');
  const [result, setResult] = useState<Outcome | null>(null);
  const [perFact, setPerFact] = useState<PerFact>({});
  const label = new Map(round.items.map((i) => [i.factId, i.item]));
  const unplaced = round.items.filter((i) => !(i.factId in placement));

  const toggle = (factId: string) => {
    const next = selected === factId ? null : factId;
    setSelected(next);
    setSaid(next ? `Selected ${label.get(factId)}. Now choose a group.` : `${label.get(factId)} deselected.`);
  };

  const place = (group: string) => {
    if (!selected) {
      setSaid('Select an item first, then choose its group.');
      return;
    }
    setPlacement({ ...placement, [selected]: group });
    setSaid(`Placed ${label.get(selected)} in ${group}.`);
    setSelected(null);
    setNotice('');
  };

  const remove = (factId: string) => {
    const next = { ...placement };
    delete next[factId];
    setPlacement(next);
    setSaid(`Removed ${label.get(factId)}. It is back in the list.`);
  };

  const check = () => {
    if (result) return;
    if (unplaced.length > 0) {
      setNotice(`Place every item first: ${unplaced.length} left.`);
      return;
    }
    const graded = gradeConnections(round, placement);
    const right = Object.values(graded).filter(Boolean).length;
    const total = round.items.length;
    const ok = right === total;
    setPerFact(graded);
    setSaid('');
    setResult(outcome(ok, ok ? 'Every item is in its group.' : `${right} of ${total} items are in the right group.`, Object.entries(placement).sort().join()));
  };

  return (
    <GameFrame type="connections" result={result} notice={notice} onContinue={() => onDone(perFact)}>
      <p class="game__question">Select an item, then the group it belongs to.</p>
      {!result && unplaced.length > 0 && (
        <ul class="chips" aria-label="Items to place">
          {unplaced.map((i) => (
            <li key={i.factId}>
              <button type="button" class="chip" aria-pressed={selected === i.factId} data-fact-id={i.factId} onClick={() => toggle(i.factId)}>
                {i.item}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div class="buckets">
        {round.groups.map((g) => {
          const inGroup = round.items.filter((i) => placement[i.factId] === g);
          return (
            <section class="bucket" key={g} aria-label={`Group: ${g}`}>
              <button type="button" class="btn btn--secondary bucket__button" data-group={g} disabled={!!result} onClick={() => place(g)}>
                <span class="sr-only">Place in</span> {g}
              </button>
              <ul class="bucket__items">
                {inGroup.map((i) => {
                  const ok = result ? perFact[i.factId] : null;
                  return (
                    <li key={i.factId} class="bucket__item">
                      {i.item}
                      {result ? (
                        <span class={ok ? 'mark mark--ok' : 'mark mark--miss'}>
                          {ok ? ' ✓ right group' : ` ✗ belongs in ${round.solution[i.factId]}`}
                        </span>
                      ) : (
                        <button type="button" class="btn btn--quiet btn--small" onClick={() => remove(i.factId)}>
                          Remove <span class="sr-only">{i.item}</span>
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
      <LiveRegion hidden>{said}</LiveRegion>
      {!result && (
        <button type="button" class="btn btn--primary" onClick={check}>
          Check
        </button>
      )}
    </GameFrame>
  );
}
