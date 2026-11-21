import { useEffect, useId, useMemo, useRef, useState } from 'preact/hooks';
import { gradeMap, paddedViewBox, type MapRound, type PerFact, type ViewBox } from '../../engine/rounds';
import { GameFrame, outcome, type Outcome } from './GameFrame';
import { areaLabel, describeArea } from './mapDescribe';
import { loadWorldMap, type MapFeature, type WorldMap } from './mapData';

interface Area {
  feature: MapFeature;
  label: string;
}

/**
 * Find a place on the map. The candidate areas are a roving-focus radio group drawn in SVG
 * (arrow keys move and select, like native radios); "Use a list instead" shows the same choices as radios.
 */
export function MapGame({ round, onDone }: { round: MapRound; onDone: (p: PerFact) => void }) {
  const id = useId();
  const [map, setMap] = useState<WorldMap | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [useList, setUseList] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [focusIndex, setFocusIndex] = useState(0);
  const [notice, setNotice] = useState('');
  const [result, setResult] = useState<Outcome | null>(null);
  const [perFact, setPerFact] = useState<PerFact>({});
  const group = useRef<SVGGElement>(null);

  useEffect(() => {
    let live = true;
    loadWorldMap().then(
      (m) => live && setMap(m),
      () => live && setLoadError(true),
    );
    return () => {
      live = false;
    };
  }, []);

  const { view, areas } = useMemo(() => {
    if (!map) return { view: null, areas: [] as Area[] };
    const byId = new Map(map.features.map((f) => [f.id, f]));
    const feats = round.candidates.map((c) => byId.get(c)).filter((f): f is MapFeature => f !== undefined);
    const v: ViewBox = round.viewBox ?? paddedViewBox(feats.map((f) => f.bbox)) ?? [0, 0, 1000, 520];
    return { view: v, areas: feats.map((f, i) => ({ feature: f, label: areaLabel(i, describeArea(f, v)) })) };
  }, [map, round]);

  const choose = (index: number, focus: boolean) => {
    if (result || areas.length === 0) return;
    const i = (index + areas.length) % areas.length;
    setSelected(areas[i].feature.id);
    setFocusIndex(i);
    setNotice('');
    if (focus) group.current?.querySelectorAll<SVGGElement>('[role="radio"]')[i]?.focus();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const current = Math.max(0, areas.findIndex((a) => a.feature.id === selected));
    const at = selected === null ? focusIndex : current;
    switch (e.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        e.preventDefault();
        choose(selected === null ? at : at + 1, true);
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        e.preventDefault();
        choose(selected === null ? at : at - 1, true);
        break;
      case 'Home':
        e.preventDefault();
        choose(0, true);
        break;
      case 'End':
        e.preventDefault();
        choose(areas.length - 1, true);
        break;
      case ' ':
      case 'Enter':
        e.preventDefault();
        choose(focusIndex, true);
        break;
    }
  };

  const check = () => {
    if (result) return;
    if (!selected) {
      setNotice('Choose an area first.');
      return;
    }
    const graded = gradeMap(round, selected);
    const ok = graded[round.factId];
    const targetIndex = areas.findIndex((a) => a.feature.id === round.target);
    const name = areas[targetIndex]?.feature.name ?? '';
    setPerFact(graded);
    setResult(outcome(ok, `${ok ? "That's" : 'The answer is'} area ${targetIndex + 1}: ${name}.`, `${round.factId}|${selected}`));
  };

  const stateClass = (fid: string) =>
    ['map-area', selected === fid ? 'is-selected' : '', result && fid === round.target ? 'is-answer' : '', result && fid === selected && fid !== round.target ? 'is-miss' : '']
      .filter(Boolean)
      .join(' ');

  return (
    <GameFrame type="map" result={result} notice={notice} onContinue={() => onDone(perFact)}>
      <p class="game__question" id={`${id}-prompt`}>
        {round.prompt}
      </p>
      <button type="button" class="btn btn--quiet" aria-pressed={useList} onClick={() => setUseList(!useList)}>
        Use a list instead
      </button>
      {loadError && <p role="alert">The map would not unfold. Try the list instead.</p>}
      {!map && !loadError && (
        <p class="loading" role="status">
          Unfolding the map…
        </p>
      )}
      {map && view && !useList && (
        <svg class="world-map" viewBox={view.join(' ')} data-testid="world-map">
          <g aria-hidden="true" class="map-land">
            {map.features
              .filter((f) => !round.candidates.includes(f.id))
              .map((f) => (
                <path key={f.id} d={f.d} vector-effect="non-scaling-stroke" />
              ))}
          </g>
          <g role="radiogroup" aria-labelledby={`${id}-prompt`} ref={group} onKeyDown={onKeyDown}>
            {areas.map((a, i) => {
              const fid = a.feature.id;
              const tabbable = selected === null ? i === focusIndex : selected === fid;
              const [x0, y0, x1, y1] = a.feature.bbox;
              return (
                <g
                  key={fid}
                  role="radio"
                  aria-checked={selected === fid}
                  aria-label={a.label}
                  tabindex={tabbable ? 0 : -1}
                  class={stateClass(fid)}
                  data-feature-id={fid}
                  onClick={() => choose(i, true)}
                  onFocus={() => setFocusIndex(i)}
                >
                  <path d={a.feature.d} vector-effect="non-scaling-stroke" />
                  <text x={(x0 + x1) / 2} y={(y0 + y1) / 2} class="map-area__num" aria-hidden="true" font-size={Math.max(view[2], view[3]) / 22}>
                    {i + 1}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>
      )}
      {map && view && useList && (
        <fieldset class="options" disabled={!!result}>
          <legend class="sr-only">{round.prompt}</legend>
          {areas.map((a, i) => (
            <div class="option" key={a.feature.id}>
              <input
                type="radio"
                id={`${id}-area-${i}`}
                name={`${id}-area`}
                value={a.feature.id}
                data-feature-id={a.feature.id}
                checked={selected === a.feature.id}
                onChange={() => choose(i, false)}
              />
              <label htmlFor={`${id}-area-${i}`}>
                {a.label}
                {result && a.feature.id === round.target && <span class="mark mark--ok"> ✓ {a.feature.name}</span>}
              </label>
            </div>
          ))}
        </fieldset>
      )}
      {map && <p class="map-credit">{map.attribution}</p>}
      {!result && (
        <button type="button" class="btn btn--primary" onClick={check} disabled={!map}>
          Check
        </button>
      )}
    </GameFrame>
  );
}
