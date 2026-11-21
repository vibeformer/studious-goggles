/**
 * The host's original art as plain shape data: a ghost salesman with a bowler hat, a moustache,
 * a bow tie, a briefcase of volumes, and a wispy tail. Host.tsx renders it inline;
 * scripts/build-icons.ts writes public/art/host.svg and the icons from the same shapes.
 */

export type Mood = 'greet' | 'knock' | 'cheer' | 'think';
export const MOODS: readonly Mood[] = ['greet', 'knock', 'cheer', 'think'];

export interface Shape {
  tag: 'path' | 'ellipse' | 'circle' | 'rect';
  attrs: Record<string, string | number>;
}

export const HOST_VIEWBOX = '0 0 200 220';

const INK = '#15121c';
const GHOST = '#eafaf7';
const GLOW = '#9fe3dc';
const GOLD = '#e0b84f';
const HAT = '#2a1f33';

const path = (d: string, attrs: Record<string, string | number> = {}): Shape => ({ tag: 'path', attrs: { d, ...attrs } });
const stroke = (color: string, width: number) => ({ fill: 'none', stroke: color, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });

/** An arm: a glow outline with a pale core, and a round hand. */
const arm = (d: string, hand: [number, number], cls?: string): Shape[] => [
  path(d, { ...stroke(GLOW, 11), ...(cls ? { class: cls } : {}) }),
  path(d, { ...stroke(GHOST, 6), ...(cls ? { class: cls } : {}) }),
  { tag: 'circle', attrs: { cx: hand[0], cy: hand[1], r: 6.5, fill: GHOST, stroke: GLOW, 'stroke-width': 2.5, ...(cls ? { class: cls } : {}) } },
];

const SHADOW: Shape[] = [{ tag: 'ellipse', attrs: { cx: 100, cy: 208, rx: 46, ry: 7, fill: GLOW, 'fill-opacity': 0.18 } }];

const BODY: Shape[] = [
  path(
    'M60 100C60 64 78 46 100 46C122 46 140 64 140 100L140 166C140 176 133 181 127 175C121 169 115 183 107 185C99 187 97 173 89 177C81 181 77 197 66 192C56 187 63 174 60 164Z',
    { fill: GHOST, stroke: GLOW, 'stroke-width': 3, class: 'host__body' },
  ),
];

const HAT_SHAPES: Shape[] = [
  path('M74 52C74 22 126 22 126 52Z', { fill: HAT }),
  { tag: 'rect', attrs: { x: 74, y: 43, width: 52, height: 7, fill: GOLD } },
  { tag: 'ellipse', attrs: { cx: 100, cy: 53, rx: 40, ry: 6, fill: HAT } },
];

const EYES: Record<Mood, Shape[]> = {
  greet: [
    { tag: 'ellipse', attrs: { cx: 86, cy: 86, rx: 5, ry: 7, fill: INK } },
    { tag: 'ellipse', attrs: { cx: 114, cy: 86, rx: 5, ry: 7, fill: INK } },
    { tag: 'circle', attrs: { cx: 88, cy: 83, r: 1.6, fill: '#ffffff' } },
    { tag: 'circle', attrs: { cx: 116, cy: 83, r: 1.6, fill: '#ffffff' } },
  ],
  knock: [
    path('M78 73L92 70M108 70L122 73', stroke(INK, 2.5)),
    { tag: 'ellipse', attrs: { cx: 86, cy: 86, rx: 5, ry: 7, fill: INK } },
    { tag: 'ellipse', attrs: { cx: 114, cy: 86, rx: 5, ry: 7, fill: INK } },
  ],
  cheer: [path('M79 89Q86 79 93 89M107 89Q114 79 121 89', stroke(INK, 3))],
  think: [
    path('M79 74L92 76M108 72L121 70', stroke(INK, 2.5)),
    { tag: 'ellipse', attrs: { cx: 88, cy: 84, rx: 4, ry: 5.5, fill: INK } },
    { tag: 'ellipse', attrs: { cx: 116, cy: 84, rx: 4, ry: 5.5, fill: INK } },
  ],
};

const FACE: Shape[] = [
  { tag: 'circle', attrs: { cx: 76, cy: 101, r: 6, fill: '#f4a9a0', 'fill-opacity': 0.55 } },
  { tag: 'circle', attrs: { cx: 124, cy: 101, r: 6, fill: '#f4a9a0', 'fill-opacity': 0.55 } },
  path('M85 101Q93 95 100 100Q107 95 115 101Q108 105 100 103Q92 105 85 101Z', { fill: '#6b4a2f' }),
];

const MOUTH: Record<Mood, Shape[]> = {
  greet: [path('M89 108Q100 118 111 108', stroke(INK, 3))],
  knock: [{ tag: 'ellipse', attrs: { cx: 100, cy: 111, rx: 4, ry: 5, fill: INK } }],
  cheer: [path('M87 107Q100 124 113 107Z', { fill: INK, stroke: INK, 'stroke-width': 2, 'stroke-linejoin': 'round' })],
  think: [path('M92 111Q100 108 108 112', stroke(INK, 3))],
};

const BOW_TIE: Shape[] = [
  path('M100 128L84 120L84 136ZM100 128L116 120L116 136Z', { fill: '#b8433f', stroke: '#7a2a28', 'stroke-width': 1.5, 'stroke-linejoin': 'round' }),
  { tag: 'circle', attrs: { cx: 100, cy: 128, r: 4, fill: GOLD } },
];

const BRIEFCASE: Shape[] = [
  ...arm('M138 126Q150 132 152 144', [152, 146]),
  { tag: 'rect', attrs: { x: 134, y: 133, width: 9, height: 16, fill: '#7a2f2a' } },
  { tag: 'rect', attrs: { x: 144, y: 130, width: 9, height: 19, fill: '#2f4a6b' } },
  { tag: 'rect', attrs: { x: 154, y: 133, width: 9, height: 16, fill: '#3f6b3a' } },
  { tag: 'rect', attrs: { x: 164, y: 135, width: 8, height: 14, fill: '#7a5a2a' } },
  path('M134 138h9M144 135h9M154 138h9M164 140h8', { fill: 'none', stroke: GOLD, 'stroke-width': 1.5 }),
  { tag: 'rect', attrs: { x: 130, y: 147, width: 46, height: 33, rx: 5, fill: '#3b2416', stroke: GOLD, 'stroke-width': 2 } },
  { tag: 'rect', attrs: { x: 149, y: 159, width: 8, height: 6, rx: 1, fill: GOLD } },
];

const LEFT_ARM: Record<Mood, Shape[]> = {
  greet: arm('M62 120Q44 108 46 88', [46, 84], 'host__wave'),
  knock: [
    ...arm('M62 122Q42 122 30 110', [28, 106], 'host__fist'),
    path('M16 92L8 87M13 106H4M16 120L8 125', { ...stroke(GOLD, 3), class: 'host__knock-lines' }),
  ],
  cheer: [
    ...arm('M62 116Q50 90 52 66', [52, 62]),
    path('M30 46L33 54L41 57L33 60L30 68L27 60L19 57L27 54Z', { fill: GOLD, class: 'host__sparkle' }),
    path('M172 40L174 46L180 48L174 50L172 56L170 50L164 48L170 46Z', { fill: GOLD, class: 'host__sparkle' }),
  ],
  think: [
    ...arm('M64 128Q78 134 84 120', [84, 118]),
    { tag: 'circle', attrs: { cx: 150, cy: 62, r: 4, fill: GLOW } },
    { tag: 'circle', attrs: { cx: 160, cy: 49, r: 6, fill: GLOW } },
    { tag: 'circle', attrs: { cx: 174, cy: 33, r: 9, fill: GLOW } },
  ],
};

export function hostShapes(mood: Mood): Shape[] {
  return [...SHADOW, ...BODY, ...HAT_SHAPES, ...EYES[mood], ...FACE, ...MOUTH[mood], ...BOW_TIE, ...BRIEFCASE, ...LEFT_ARM[mood]];
}

const esc = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

/** A standalone SVG document of the host (for public/art/host.svg and the icons). */
export function hostSvgString(mood: Mood, title: string, opts: { background?: string; size?: number } = {}): string {
  const body = hostShapes(mood)
    .map((s) => `  <${s.tag} ${Object.entries(s.attrs).map(([k, v]) => `${k}="${esc(String(v))}"`).join(' ')}/>`)
    .join('\n');
  const size = opts.size ? ` width="${opts.size}" height="${opts.size * (220 / 200)}"` : '';
  const bg = opts.background ? `  <rect x="-10" y="-10" width="220" height="240" fill="${opts.background}"/>\n` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${HOST_VIEWBOX}"${size} role="img" aria-labelledby="t">\n  <title id="t">${esc(title)}</title>\n${bg}${body}\n</svg>\n`;
}
