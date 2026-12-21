/**
 * Rank emblems in the style of Rainbow Six Siege ranks: a tier-coloured banner hanging
 * from a rod, a black inner banner, and an ornament on top that grows with the tier.
 * Copper to Gold carry the division as a roman numeral; Platinum and up get side
 * brackets, a star and three chevrons. Everything is drawn in a 100 x 100 box.
 *
 * The drawing is plain data so the app (react-native-svg) and the preview sheet
 * (an SVG string) draw exactly the same shapes.
 */

export type Shape =
  | { kind: 'poly'; points: string; fill?: string; stroke?: string; sw?: number; opacity?: number }
  | { kind: 'path'; d: string; fill?: string; stroke?: string; sw?: number; opacity?: number }
  | { kind: 'rect'; x: number; y: number; w: number; h: number; r: number; fill?: string; stroke?: string; sw?: number }
  | { kind: 'text'; x: number; y: number; text: string; size: number; fill: string };

interface Palette {
  base: string;
  dark: string;
  light: string;
}

/** Banner colours per tier, Copper to Champion, matched to the game's ranks. */
export const EMBLEM_COLORS: Palette[] = [
  { base: '#C62828', dark: '#8E1717', light: '#E5483F' }, // Copper
  { base: '#C47A3A', dark: '#93582A', light: '#E09A58' }, // Bronze
  { base: '#A9A9A9', dark: '#7D7D7D', light: '#D9D9D9' }, // Silver
  { base: '#EEC229', dark: '#C49712', light: '#FFE470' }, // Gold
  { base: '#3CC8CF', dark: '#23949B', light: '#A4F2F4' }, // Platinum
  { base: '#22C470', dark: '#148C4F', light: '#86EEB6' }, // Emerald
  { base: '#9B7BFF', dark: '#6C52D4', light: '#CDBBFF' }, // Diamond
  { base: '#E0156F', dark: '#A50E51', light: '#F681B3' }, // Champion
];

const UNRANKED: Palette = { base: '#4A505C', dark: '#383D47', light: '#5F6673' };
const METAL = '#DCDCDC';
const INK = '#0B0B0D';
const WHITE = '#FFFFFF';

interface Banner {
  l: number;
  r: number;
  top: number;
  /** Where the straight sides end. */
  side: number;
  /** The bottom point. */
  tip: number;
}

const bannerPoints = (b: Banner) => `${b.l},${b.top} ${b.r},${b.top} ${b.r},${b.side} 50,${b.tip} ${b.l},${b.side}`;

/** Height of the banner's bottom edge at x. */
function edgeY(b: Banner, x: number): number {
  if (x <= 50) return b.side + ((x - b.l) / (50 - b.l)) * (b.tip - b.side);
  return b.side + ((b.r - x) / (b.r - 50)) * (b.tip - b.side);
}

/** A vertical stripe from a to b that follows the banner's pointed bottom. */
function stripe(b: Banner, a: number, c: number, fill: string, opacity?: number): Shape {
  const pts = [`${a},${b.top}`, `${c},${b.top}`, `${c},${r1(edgeY(b, c))}`];
  if (a < 50 && c > 50) pts.push(`50,${b.tip}`);
  pts.push(`${a},${r1(edgeY(b, a))}`);
  return { kind: 'poly', points: pts.join(' '), fill, opacity };
}

const r1 = (n: number) => Math.round(n * 10) / 10;

function star(cx: number, cy: number, outer: number, inner: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push(`${r1(cx + radius * Math.cos(angle))},${r1(cy + radius * Math.sin(angle))}`);
  }
  return pts.join(' ');
}

function hexagon(cx: number, cy: number, radius: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 3;
    pts.push(`${r1(cx + radius * Math.cos(angle))},${r1(cy + radius * Math.sin(angle))}`);
  }
  return pts.join(' ');
}

const rhombus = (cx: number, cy: number, w: number, h: number) =>
  `${cx},${cy - h} ${cx + w},${cy} ${cx},${cy + h} ${cx - w},${cy}`;

const line = (d: string, stroke: string, sw: number, opacity?: number): Shape => ({ kind: 'path', d, stroke, sw, fill: 'none', opacity });

/** Roman numerals drawn as blocks, like the game's, centred on x = 50. */
function numeral(text: string, top: number, height: number, fill: string): Shape[] {
  const iWidth = height * 0.26;
  const vWidth = height * 0.72;
  const gap = height * 0.14;
  const widths = [...text].map((ch) => (ch === 'V' ? vWidth : iWidth));
  let x = 50 - (widths.reduce((a, b) => a + b, 0) + gap * (text.length - 1)) / 2;
  const shapes: Shape[] = [];
  for (const ch of text) {
    if (ch === 'V') {
      const arm = vWidth * 0.34;
      const foot = vWidth * 0.33;
      const notch = height * 0.66;
      shapes.push({
        kind: 'poly',
        points: [
          [x, top], [x + arm, top], [x + vWidth / 2, top + notch], [x + vWidth - arm, top],
          [x + vWidth, top], [x + vWidth / 2 + foot / 2, top + height], [x + vWidth / 2 - foot / 2, top + height],
        ].map(([px, py]) => `${r1(px)},${r1(py)}`).join(' '),
        fill,
      });
      x += vWidth + gap;
    } else {
      shapes.push({ kind: 'rect', x: r1(x), y: top, w: r1(iWidth), h: height, r: 0, fill });
      x += iWidth + gap;
    }
  }
  return shapes;
}

function ornament(tierIndex: number): Shape[] {
  const s = (points: string): Shape => ({ kind: 'poly', points, fill: 'none', stroke: tierIndex >= 4 ? WHITE : METAL, sw: 2.4 });
  switch (tierIndex) {
    case 0: // Copper: one small diamond
      return [s(rhombus(50, 8, 5, 4.5)), line('M50 12.5 V15', METAL, 2.4)];
    case 1: // Bronze: a taller diamond on a stem
      return [s(rhombus(50, 6.5, 5.5, 5)), line('M50 11.5 V15', METAL, 2.4)];
    case 2: // Silver: two diamonds
      return [s(rhombus(44, 7, 4, 4)), s(rhombus(56, 7, 4, 4)), line('M44 11 V15 M56 11 V15', METAL, 2.4)];
    case 3: // Gold: a big diamond with two angled ones
      return [
        s(rhombus(50, 6.5, 6, 5)),
        s('29,7 34.5,9 33,13.5 27.5,11.5'),
        s('71,7 65.5,9 67,13.5 72.5,11.5'),
        line('M50 11.5 V15', METAL, 2.4),
      ];
    case 4: // Platinum: a star with streaks either side
      return [
        s(star(50, 11, 9, 3.8)),
        line('M29 13 H37 M63 13 H71', WHITE, 2.4),
        line('M50 19 V22', WHITE, 2.4),
      ];
    case 5: // Emerald: a hexagonal gem
      return [s(hexagon(50, 10.5, 9)), s(hexagon(50, 10.5, 5)), line('M50 19.5 V22', WHITE, 2.4)];
    case 6: // Diamond: a cut diamond
      return [
        s('42,4 58,4 63,9.5 50,21 37,9.5'),
        line('M37 9.5 H63 M45.5 4 L44 9.5 L50 21 M54.5 4 L56 9.5 L50 21', WHITE, 1.8),
      ];
    default: // Champion: a crown
      return [{ kind: 'poly', points: '37,19 35,5 43,11 50,2 57,11 65,5 63,19', fill: 'none', stroke: WHITE, sw: 2.6 }, line('M50 19 V22', WHITE, 2.4)];
  }
}

/** A plain banner for the first four tiers (and Unranked). */
function lowTier(tierIndex: number | null, division: string): Shape[] {
  const p = tierIndex === null ? UNRANKED : EMBLEM_COLORS[tierIndex];
  const t = tierIndex ?? 0;
  const banner: Banner = [
    { l: 26, r: 74, top: 20, side: 66, tip: 82 },
    { l: 25, r: 75, top: 20, side: 69, tip: 86 },
    { l: 24, r: 76, top: 20, side: 71, tip: 90 },
    { l: 22, r: 78, top: 20, side: 72, tip: 92 },
  ][t];
  const inner: Banner = { l: 37, r: 63, top: 17, side: 59, tip: 67 };
  const shapes: Shape[] = [];

  // Gold's ribbon tails hang behind the banner.
  if (t === 3 && tierIndex !== null) {
    shapes.push({ kind: 'poly', points: '19,48 81,48 81,86 68,80 50,97 32,80 19,86', fill: p.dark });
  }
  shapes.push({ kind: 'poly', points: bannerPoints(banner), fill: p.base });
  if (t <= 1) {
    shapes.push(stripe(banner, banner.r - 4, banner.r, p.light));
  } else {
    // Silver and Gold have light stripes running down the cloth.
    const step = (banner.r - banner.l) / 9;
    for (let i = 0; i < 9; i += 2) {
      const a = banner.l + i * step;
      shapes.push(stripe(banner, r1(a), r1(a + step * 0.8), p.light, 0.55));
    }
  }
  // A darker fold under the inner banner.
  shapes.push(line(`M${banner.l + 4} ${inner.side + 2} L50 ${inner.tip + 10} L${banner.r - 4} ${inner.side + 2}`, p.dark, 4));

  if (tierIndex !== null) shapes.push(...ornament(t));
  shapes.push({ kind: 'rect', x: 18, y: 15.5, w: 64, h: 5, r: 2.5, fill: '#17181B', stroke: tierIndex === null ? '#8A909B' : METAL, sw: 2 });
  if (t >= 1 && tierIndex !== null) {
    shapes.push({ kind: 'rect', x: 34, y: 14.5, w: 32, h: 6, r: 2, fill: 'none', stroke: METAL, sw: 2 });
  }
  shapes.push({ kind: 'poly', points: bannerPoints(inner), fill: INK });

  if (tierIndex === null) {
    shapes.push({ kind: 'text', x: 50, y: 47, text: '?', size: 24, fill: '#C9CED6' });
  } else {
    shapes.push(...numeral(division, 27, 21, WHITE));
    if (t >= 2) shapes.push(line('M41 56 L50 61.5 L59 56', WHITE, 2.4));
  }
  return shapes;
}

/**
 * Platinum and up: side brackets, ribbon tails and three chevrons. Divisions V to II
 * show their numeral; division I and Champion (which has no divisions) show a star.
 */
function highTier(tierIndex: number, division: string): Shape[] {
  const p = EMBLEM_COLORS[tierIndex];
  const banner: Banner = { l: 21, r: 79, top: 24, side: 79, tip: 93 };
  const inner: Banner = { l: 36, r: 64, top: 22, side: 71, tip: 80 };
  return [
    line('M25 40 H10 V72 L25 84', p.light, 2.4),
    line('M75 40 H90 V72 L75 84', p.light, 2.4),
    { kind: 'poly', points: '18,50 82,50 82,94 71,87 50,99 29,87 18,94', fill: p.light },
    { kind: 'poly', points: bannerPoints(banner), fill: p.base },
    stripe(banner, 21, 25, p.dark),
    stripe(banner, 75, 79, p.dark),
    ...[30, 44, 58].map((y) => line(`M23 ${y} L50 ${y + 14} L77 ${y}`, p.light, 3.2, 0.6)),
    ...ornament(tierIndex),
    { kind: 'rect', x: 15, y: 20, w: 70, h: 5, r: 2.5, fill: '#17181B', stroke: METAL, sw: 2 },
    { kind: 'rect', x: 33, y: 18, w: 34, h: 8, r: 2, fill: 'none', stroke: METAL, sw: 2 },
    { kind: 'poly', points: bannerPoints(inner), fill: INK },
    ...(division && division !== 'I'
      ? numeral(division, 31, 19, WHITE)
      : [{ kind: 'poly', points: star(50, 41, 10.5, 4.4), fill: tierIndex === 7 ? '#F7BBD6' : WHITE } as Shape]),
    ...[56, 61.5, 67].map((y) => line(`M41 ${y} L50 ${y + 5.5} L59 ${y}`, WHITE, 2.6)),
  ];
}

/** The shapes for a rank's emblem. Null draws a grey Unranked banner with a question mark. */
export function emblemShapes(tierIndex: number | null, division = ''): Shape[] {
  if (tierIndex === null || tierIndex < 4) return lowTier(tierIndex, division);
  return highTier(Math.min(tierIndex, EMBLEM_COLORS.length - 1), division);
}

/** The emblem as a standalone SVG string, for previews. */
export function emblemSvg(tierIndex: number | null, division = '', size = 100): string {
  const attrs = (s: { fill?: string; stroke?: string; sw?: number; opacity?: number }) =>
    [
      `fill="${s.fill ?? 'none'}"`,
      s.stroke ? `stroke="${s.stroke}" stroke-width="${s.sw ?? 1}" stroke-linejoin="miter"` : '',
      s.opacity !== undefined ? `opacity="${s.opacity}"` : '',
    ].join(' ');
  const body = emblemShapes(tierIndex, division)
    .map((s) => {
      switch (s.kind) {
        case 'poly':
          return `<polygon points="${s.points}" ${attrs(s)}/>`;
        case 'path':
          return `<path d="${s.d}" ${attrs(s)}/>`;
        case 'rect':
          return `<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" rx="${s.r}" ${attrs(s)}/>`;
        case 'text':
          return `<text x="${s.x}" y="${s.y}" font-size="${s.size}" font-weight="900" font-family="Arial, sans-serif" text-anchor="middle" fill="${s.fill}">${s.text}</text>`;
      }
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100">${body}</svg>`;
}
