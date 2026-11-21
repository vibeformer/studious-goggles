import { useId } from 'preact/hooks';

const HOURS = Array.from({ length: 24 }, (_, h) => String(h).padStart(2, '0'));
const MINUTES = ['00', '15', '30', '45'];

/** A local time on the quarter hour, as an hour select and a minute select. */
export function TimeSelect({ legend, value, onChange, testId }: { legend: string; value: string; onChange: (hhmm: string) => void; testId?: string }) {
  const id = useId();
  const [hh, mm0] = value.split(':');
  const mm = MINUTES.includes(mm0) ? mm0 : '00';
  return (
    <fieldset class="time-select" data-testid={testId}>
      <legend>{legend}</legend>
      <label htmlFor={`${id}-h`}>Hour</label>
      <select id={`${id}-h`} value={hh} onChange={(e) => onChange(`${e.currentTarget.value}:${mm}`)}>
        {HOURS.map((h) => (
          <option key={h} value={h}>
            {h}
          </option>
        ))}
      </select>
      <label htmlFor={`${id}-m`}>Minute</label>
      <select id={`${id}-m`} value={mm} onChange={(e) => onChange(`${hh}:${e.currentTarget.value}`)}>
        {MINUTES.map((m) => (
          <option key={m} value={m}>
            {m}
          </option>
        ))}
      </select>
    </fieldset>
  );
}
