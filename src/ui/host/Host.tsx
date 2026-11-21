import { h } from 'preact';
import { useEffect, useId } from 'preact/hooks';
import { brand } from '../../config/brand';
import { HOST_VIEWBOX, hostShapes, type Mood } from './art';
import { speak } from './speech';

export type { Mood };

const MOOD_TEXT: Record<Mood, string> = {
  greet: 'waving hello',
  knock: 'knocking at the door',
  cheer: 'cheering',
  think: 'thinking',
};

/** The host: original inline SVG (role="img" with a title) and an optional speech bubble. */
export function Host(props: { mood?: Mood; line?: string; live?: boolean; voice?: boolean; size?: 'sm' | 'md' | 'lg' }) {
  const mood = props.mood ?? 'greet';
  const titleId = useId();
  useEffect(() => {
    if (props.voice && props.line) speak(props.line, true);
  }, [props.voice, props.line]);
  return (
    <div class={`host host--${mood} host--${props.size ?? 'md'}`} data-testid="host" data-mood={mood}>
      <svg class="host__art" viewBox={HOST_VIEWBOX} role="img" aria-labelledby={titleId}>
        <title id={titleId}>{`${brand.hostName}, ${brand.hostTitle}, ${MOOD_TEXT[mood]}`}</title>
        {hostShapes(mood).map((s, i) => h(s.tag, { key: i, ...s.attrs }))}
      </svg>
      {props.line !== undefined && (
        <p class="host__bubble" aria-live={props.live ? 'polite' : undefined}>
          {props.line}
        </p>
      )}
    </div>
  );
}
