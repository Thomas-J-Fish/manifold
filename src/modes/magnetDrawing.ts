/* How the pieces on a board of magnets and charges are drawn.
 *
 * North is red and south is blue, everywhere and for nothing else; current is
 * amber; a push is drawn from the piece it acts on. Coordinates are the board's
 * own centimetres. */

import type { Layer } from '../plot/scene';
import { CORE, halfSize, type Piece } from '../core/physics/magnets';
import { radiusOf, type ChargePiece } from '../core/physics/charges';
import { closed, disc, EDGE, FAINT, line, words, type Point } from './drawing';

export { arrow, closed, disc, headOn, line, words } from './drawing';

export const NORTH = '#ef5b5b';
export const SOUTH = '#4f8ff0';
export const CURRENT = '#fbbf24';
export const FIELD = '#9aa6f5';
export const PUSH = '#34d399';
export const CHARGED = { plus: '#ef5b5b', minus: '#4f8ff0', none: '#8b93a7' };
const IRON = '#8b93a7';

/** A wire end on: a dot for current towards you, a cross for current away. */
export function endOn(x: number, y: number, r: number, current: number, metal = '#1b2030'): Layer[] {
  const out: Layer[] = [disc(x, y, r, metal, CURRENT, 1.5)];
  if (current > 0) out.push(disc(x, y, r * 0.3, CURRENT, CURRENT, 0.5));
  if (current < 0) {
    const d = r * 0.6;
    out.push(line([[x - d, y - d], [x + d, y + d]], CURRENT, 1.6), line([[x - d, y + d], [x + d, y - d]], CURRENT, 1.6));
  }
  return out;
}

/** `along` runs towards the north end; `across` is to its left. */
const framed = (p: { x: number; y: number; angle: number }) => {
  const a = (p.angle * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return (u: number, v: number): Point => [p.x + u * c - v * s, p.y + u * s + v * c];
};

/**
 * One piece of the magnets board. `inside` is the field running along a piece
 * of iron from end to end, in tesla, which is what says where its poles are.
 */
export function drawPiece(p: Piece, selected: boolean, names: boolean, needle: { x: number; y: number } | null, inside = 0): Layer[] {
  const at = framed(p);
  const { l: hl, w: hw } = halfSize(p);
  const l = hl * 100;
  const w = hw * 100;
  const outline = selected ? '#8b7cf6' : EDGE;
  const width = selected ? 2.2 : 1.2;
  const out: Layer[] = [];
  const box = (from: number, to: number, half: number, fill: string, edge = outline) =>
    closed([at(from, -half), at(to, -half), at(to, half), at(from, half)], fill, edge, width);

  switch (p.kind) {
    case 'magnet': {
      out.push(box(-l, 0, w, SOUTH), box(0, l, w, NORTH));
      const size = Math.max(10, Math.min(18, w * 14));
      out.push(words(...at(l * 0.72, 0), 'N', '#ffffff', size, true), words(...at(-l * 0.72, 0), 'S', '#ffffff', size, true));
      break;
    }
    case 'iron': {
      out.push(box(-l, l, w, IRON));
      if (Math.abs(inside) > 2e-3) {
        const way = Math.sign(inside);
        out.push(words(...at(way * l * 0.72, 0), 'N', '#7a1f1f', 12, true), words(...at(-way * l * 0.72, 0), 'S', '#16356e', 12, true));
      }
      break;
    }
    case 'coil': {
      const current = p.values.current * p.values.turns;
      if (p.values.core >= 0.5) out.push(box(-l, l, w * CORE, 'rgba(139,147,167,0.55)', 'rgba(203,213,225,0.5)'));
      const shown = Math.max(3, Math.min(12, Math.round((l * 2) / 0.75), p.values.turns));
      const r = Math.min(0.3, (0.8 * l) / shown);
      const where = Array.from({ length: shown }, (_, i) => -l + ((i + 0.5) / shown) * 2 * l);
      // The front half of each turn, crossing from the lower wire to the upper.
      for (const u of where) out.push({ ...line([at(u, -w), at(u, w)], CURRENT, 1.4), alpha: 0.28 } as Layer);
      for (const u of where) out.push(...endOn(...at(u, w), r, current), ...endOn(...at(u, -w), r, -current));
      if (selected) out.push(box(-l - 0.2, l + 0.2, w + 0.45, 'rgba(0,0,0,0)'));
      if (current !== 0) {
        const way = Math.sign(current);
        out.push(words(...at(way * (l + 0.7), 0), 'N', NORTH, 13, true), words(...at(-way * (l + 0.7), 0), 'S', SOUTH, 13, true));
      }
      break;
    }
    case 'wire':
      out.push(...endOn(p.x, p.y, 0.4, p.values.current));
      if (selected) out.push(disc(p.x, p.y, 0.6, 'rgba(0,0,0,0)', outline, width));
      break;
    case 'earth': {
      out.push(disc(p.x, p.y, l, '#15395c', outline, width));
      const half = l * 0.55;
      const thin = l * 0.11;
      // The magnet it behaves as though it had inside it, south end to the north.
      out.push(closed([at(0, -thin), at(half, -thin), at(half, thin), at(0, thin)], SOUTH, 'rgba(0,0,0,0)'));
      out.push(closed([at(-half, -thin), at(0, -thin), at(0, thin), at(-half, thin)], NORTH, 'rgba(0,0,0,0)'));
      out.push(line([at(-l * 1.12, 0), at(-l, 0)], EDGE, 1.4), line([at(l, 0), at(l * 1.12, 0)], EDGE, 1.4));
      out.push(words(...at(l * 1.12 + 0.55, 0), 'North Pole', FAINT, 11), words(...at(-l * 1.12 - 0.55, 0), 'South Pole', FAINT, 11));
      break;
    }
    case 'compass': {
      out.push(disc(p.x, p.y, 0.72, 'rgba(15,18,26,0.92)', outline, width));
      if (needle) {
        const size = Math.hypot(needle.x, needle.y);
        if (size > 0) {
          const ux = needle.x / size;
          const uy = needle.y / size;
          const tip = 0.6;
          const side = 0.16;
          out.push(
            closed([[p.x + tip * ux, p.y + tip * uy], [p.x - side * uy, p.y + side * ux], [p.x + side * uy, p.y - side * ux]], NORTH, NORTH, 0.5),
            closed([[p.x - tip * ux, p.y - tip * uy], [p.x - side * uy, p.y + side * ux], [p.x + side * uy, p.y - side * ux]], '#e2e8f0', '#e2e8f0', 0.5),
          );
        }
      }
      break;
    }
  }
  if (names && p.label) out.push(words(p.x, p.y - Math.max(w, Math.abs(Math.sin((p.angle * Math.PI) / 180)) * l) - 0.6, p.label, FAINT, 11));
  return out;
}

/** A sphere, plate or test charge, with as many signs on it as it has charge. */
export function drawCharge(p: ChargePiece, selected: boolean, names: boolean): Layer[] {
  const q = p.values.charge;
  const colour = q > 0 ? CHARGED.plus : q < 0 ? CHARGED.minus : CHARGED.none;
  const outline = selected ? '#8b7cf6' : EDGE;
  const width = selected ? 2.2 : 1.2;
  const sign = q > 0 ? '+' : '−';
  const out: Layer[] = [];
  const r = radiusOf(p) * 100;
  if (p.kind === 'plate') {
    const at = framed(p);
    const thick = 0.16;
    out.push(closed([at(-r, -thick), at(r, -thick), at(r, thick), at(-r, thick)], colour, outline, width));
    const count = q === 0 ? 0 : Math.max(3, Math.min(14, Math.round(Math.abs(q) / 6)));
    for (let i = 0; i < count; i++) out.push(words(...at(-r + ((i + 0.5) / count) * 2 * r, 0), sign, '#ffffff', 12, true));
  } else if (p.kind === 'probe') {
    out.push(disc(p.x, p.y, 0.32, '#f8fafc', outline, width), words(p.x, p.y, '+', '#111827', 12, true));
  } else {
    out.push(disc(p.x, p.y, r, colour, outline, width));
    if (q !== 0) out.push(words(p.x, p.y, sign, '#ffffff', Math.max(12, Math.min(26, r * 20)), true));
  }
  if (names && p.label) out.push(words(p.x, p.y - (p.kind === 'plate' ? Math.abs(Math.sin((p.angle * Math.PI) / 180)) * r : r) - 0.6, p.label, FAINT, 11));
  return out;
}

/** Plus and minus marks laid out on a body, `count` of each to begin with. */
export function marks(places: Point[], sign: '+' | '−', size = 13): Layer[] {
  return places.map(([x, y]) => words(x, y, sign, sign === '+' ? CHARGED.plus : CHARGED.minus, size, true));
}
