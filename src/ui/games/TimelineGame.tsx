import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { gradeTimeline, type PerFact, type TimelineRound } from '../../engine/rounds';
import { LiveRegion } from '../components/LiveRegion';
import { GameFrame, outcome, type Outcome } from './GameFrame';

export const formatYear = (year: number, label?: string): string => label ?? (year < 0 ? `${-year} BCE` : String(year));

type Dir = 'up' | 'down';

/** Put events in order, earliest first, with "Move up" / "Move down" buttons; every move is announced. */
export function TimelineGame({ round, onDone }: { round: TimelineRound; onDone: (p: PerFact) => void }) {
  const [order, setOrder] = useState(() => round.items.map((i) => i.factId));
  const [moved, setMoved] = useState('');
  const [result, setResult] = useState<Outcome | null>(null);
  const [perFact, setPerFact] = useState<PerFact>({});
  const list = useRef<HTMLOListElement>(null);
  const refocus = useRef<{ factId: string; dir: Dir } | null>(null);
  const byId = new Map(round.items.map((i) => [i.factId, i]));

  // Keep focus on the moved item's button; at the top or bottom, use its other button.
  useLayoutEffect(() => {
    const want = refocus.current;
    refocus.current = null;
    if (!want || !list.current) return;
    const btn = (dir: Dir) => list.current!.querySelector<HTMLButtonElement>(`button[data-fact-id="${want.factId}"][data-dir="${dir}"]`);
    const same = btn(want.dir);
    (same && !same.disabled ? same : btn(want.dir === 'up' ? 'down' : 'up'))?.focus();
  }, [order]);

  const move = (factId: string, dir: Dir) => {
    const i = order.indexOf(factId);
    const j = dir === 'up' ? i - 1 : i + 1;
    if (result || j < 0 || j >= order.length) return;
    const next = order.slice();
    [next[i], next[j]] = [next[j], next[i]];
    refocus.current = { factId, dir };
    setOrder(next);
    setMoved(`Moved "${byId.get(factId)!.event}" ${dir} to position ${j + 1} of ${order.length}.`);
  };

  const check = () => {
    if (result) return;
    const graded = gradeTimeline(round, order);
    const right = Object.values(graded).filter(Boolean).length;
    const ok = right === order.length;
    setPerFact(graded);
    setMoved('');
    setResult(outcome(ok, ok ? 'Every event is in the right place.' : `${right} of ${order.length} events are in the right place. The years are shown now.`, `${round.solution.join()}|${order.join()}`));
  };

  return (
    <GameFrame type="timeline" result={result} notice="" onContinue={() => onDone(perFact)}>
      <p class="game__question" id="timeline-help">
        Put these events in order, earliest first.
      </p>
      <ol class="timeline" ref={list} aria-describedby="timeline-help">
        {order.map((factId, i) => {
          const item = byId.get(factId)!;
          const ok = result ? perFact[factId] : null;
          return (
            <li class="timeline__item" key={factId} data-fact-id={factId}>
              <span class="timeline__pos" aria-hidden="true">
                {i + 1}
              </span>
              <span class="timeline__event">
                {item.event}
                {result && (
                  <span class={ok ? 'mark mark--ok' : 'mark mark--miss'}>
                    {' '}
                    ({formatYear(item.year, item.yearLabel)}) {ok ? '✓ right place' : `✗ belongs at position ${round.solution.indexOf(factId) + 1}`}
                  </span>
                )}
              </span>
              {!result && (
                <span class="timeline__moves">
                  <button type="button" class="btn btn--quiet btn--small" data-fact-id={factId} data-dir="up" disabled={i === 0} onClick={() => move(factId, 'up')}>
                    Move up<span class="sr-only">: {item.event}</span>
                  </button>
                  <button
                    type="button"
                    class="btn btn--quiet btn--small"
                    data-fact-id={factId}
                    data-dir="down"
                    disabled={i === order.length - 1}
                    onClick={() => move(factId, 'down')}
                  >
                    Move down<span class="sr-only">: {item.event}</span>
                  </button>
                </span>
              )}
            </li>
          );
        })}
      </ol>
      <LiveRegion hidden>{moved}</LiveRegion>
      {!result && (
        <button type="button" class="btn btn--primary" onClick={check}>
          Check
        </button>
      )}
    </GameFrame>
  );
}
