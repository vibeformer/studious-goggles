import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import type { GameType } from '../../content/schema';
import { seedFrom } from '../../engine/rng';
import { pickLine } from '../../host/pick';
import { LiveRegion } from '../components/LiveRegion';

export interface Outcome {
  ok: boolean;
  text: string;
  quip: string;
}

/** The graded result with a gentle host quip (never colour alone: the words say right or wrong). */
export function outcome(ok: boolean, text: string, seedKey: string): Outcome {
  return { ok, text, quip: pickLine(ok ? 'correct' : 'incorrect', seedFrom(seedKey)).text };
}

/**
 * Shared game shell: the data-game-type root, the polite live result region (always rendered so
 * changes are announced), and the Continue button that appears after Check.
 */
export function GameFrame(props: {
  type: GameType;
  result: Outcome | null;
  notice: string;
  onContinue: () => void;
  children: ComponentChildren;
}) {
  const cont = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (props.result) cont.current?.focus();
  }, [props.result]);
  const r = props.result;
  return (
    <section class="game" data-game-type={props.type} data-testid="game">
      {props.children}
      <LiveRegion class={['result', r ? (r.ok ? 'result--ok' : 'result--miss') : ''].join(' ')} testId="game-result">
        {r ? (
          <>
            <p class="result__text">
              <strong>{r.ok ? 'Correct!' : 'Not quite.'}</strong> {r.text}
            </p>
            <p class="result__quip">{r.quip}</p>
          </>
        ) : (
          props.notice && <p class="result__notice">{props.notice}</p>
        )}
      </LiveRegion>
      {r && (
        <button type="button" class="btn btn--primary" ref={cont} onClick={props.onContinue}>
          Continue
        </button>
      )}
    </section>
  );
}
