/* The six machines, drawn. Each takes the numbers it needs and returns layers;
 * none of them works anything out. Lengths are in drawing centimetres. */

import type { Layer } from '../plot/scene';
import { Solid, type Seen, type V3 } from '../plot/solid';
import { BAR, COIL, ELECTROMAGNET_AT, SPEED_OF_SOUND, type GridNumbers, type TransformerNumbers, type WireState } from '../core/physics/machines';
import { arrow, closed, CURRENT, disc, endOn, FIELD, headOn, line, NORTH, PUSH, SOUTH, words } from './magnetDrawing';

const PALE = '#e2e8f0';
const FAINT = '#94a3b8';
const STEEL = '#8b93a7';
const OTHER = '#fb923c';

export interface Shown {
  field: boolean;
  forces: boolean;
  current: boolean;
  names: boolean;
}

// ------------------------------------------------------------------ a wire between poles

export function drawWire(s: WireState, values: { length: number; angle: number; current: number; field: number }, seen: Seen, show: Shown): Layer[] {
  const solid = new Solid(seen, 0, -1.6);
  const half = values.length / 2 + 0.2;
  const tilt = ((90 - values.angle) * Math.PI) / 180;
  const [top, bottom] = s.down > 0 ? [NORTH, SOUTH] : [SOUTH, NORTH];
  const strong = values.field > 0;
  solid.box([0, 0, 2.6], [2, half, 0.8], strong ? top : STEEL, tilt);
  solid.box([0, 0, -2.6], [2, half, 0.8], strong ? bottom : STEEL, tilt);

  const bar = 7.2;
  const drop = Math.max(-1.05, Math.min(1.05, s.swing));
  const x = bar * Math.sin(drop);
  const z = bar - bar * Math.cos(drop);
  const reach = half + 1.3;
  solid.wire([[-3.2, -reach, bar], [3.2, -reach, bar]], STEEL, 4, 3);
  solid.wire([[-3.2, reach, bar], [3.2, reach, bar]], STEEL, 4, 3);
  const live = values.current > 0;
  const wire = '#d6a04c';
  solid.wire([[0, -reach, bar], [x, -reach, z]], wire, 2, 8);
  solid.wire([[0, reach, bar], [x, reach, z]], wire, 2, 8);
  solid.wire([[x, -reach, z], [x, reach, z]], wire, 4.5, 16);
  if (live && show.current) {
    for (const y of [-0.72, -0.24, 0.24, 0.72]) solid.head([x, y * reach, z], [0, s.way, 0], 0.26, CURRENT);
    solid.head([x / 2, -reach, (bar + z) / 2], [-s.way * x, 0, s.way * (bar - z)], 0.24, CURRENT);
    solid.head([x / 2, reach, (bar + z) / 2], [s.way * x, 0, -s.way * (bar - z)], 0.24, CURRENT);
  }
  if (strong && show.field) {
    const way: V3 = [0, -s.down * Math.sin(tilt), -s.down * Math.cos(tilt)];
    for (const i of [-1.2, 0, 1.2]) {
      for (const j of [-0.6, 0, 0.6]) {
        const across: V3 = [i, j * half * Math.cos(tilt), j * half * Math.sin(tilt)];
        solid.faint([across[0] - 1.6 * way[0], across[1] - 1.6 * way[1], across[2] - 1.6 * way[2]], [3.2 * way[0], 3.2 * way[1], 3.2 * way[2]], FIELD);
      }
    }
    if (show.names) solid.arrow([x, 0, z], [0, 2.5 * way[1], 2.5 * way[2]], '#c4b5fd', 'Field: first finger');
  }
  if (live && show.names && show.current) solid.arrow([x, 0, z], [0, s.way * (reach + 0.6), 0], CURRENT, 'Current: second finger');
  if (show.forces && Math.abs(s.force) > 1e-9) {
    solid.arrow([x, 0, z], [Math.sign(s.force) * 2.5, 0, 0], PUSH, show.names ? 'Push: thumb' : '', 4);
  }
  // Seen end on, a wire is a dot or a cross.
  if (live && show.current && Math.abs(seen.yaw) < 14 && Math.abs(seen.pitch) < 14) {
    const [px, py] = solid.at([x, -reach, z]);
    return [...solid.layers(), ...endOn(px, py, 0.36, -s.way)];
  }
  return solid.layers();
}

// ------------------------------------------------------------------ the coil

export interface CoilPicture {
  angle: number;
  width: number;
  length: number;
  split: boolean;
  motor: boolean;
  /** −1 to 1, and positive towards the reader along the side that starts on the right. */
  current: number;
  /** −1 to 1: what the meter or the battery reads. */
  volts: number;
  /** The brushes are on the gaps. */
  gap: boolean;
}

export function drawCoil(c: CoilPicture, seen: Seen, show: Shown): Layer[] {
  const solid = new Solid(seen, 0, 0.9);
  const r = c.width / 2;
  const half = c.length / 2;
  const pole = r + 0.7;
  solid.box([-pole - 1, 0, 0], [1, half, 1.3], NORTH);
  solid.box([pole + 1, 0, 0], [1, half, 1.3], SOUTH);
  if (show.names) {
    solid.flat([-pole - 1, -half - 0.1, 0], [words(...solid.at([-pole - 1, -half, 0]), 'N', '#ffffff', 18, true)]);
    solid.flat([pole + 1, -half - 0.1, 0], [words(...solid.at([pole + 1, -half, 0]), 'S', '#ffffff', 18, true)]);
  }
  if (show.field) {
    for (const z of [-0.9, 0, 0.9]) for (const y of [-0.55, 0.55]) solid.faint([-pole + 0.1, y * half, z], [2 * pole - 0.2, 0, 0], FIELD);
  }

  // ---- the coil, its two sides in two colours so that a half turn shows
  const ux = Math.cos(c.angle);
  const uz = Math.sin(c.angle);
  const on = (s: number, y: number): V3 => [s * r * ux, y, s * r * uz];
  const front = -half - 0.5;
  const ring = front - 1.7;
  const rim = 0.9;
  solid.wire([on(1, front), on(1, half + 0.4)], CURRENT, 6, 14);
  solid.wire([on(-1, front), on(-1, half + 0.4)], OTHER, 6, 14);
  solid.wire([on(1, half + 0.4), on(0, half + 0.4)], CURRENT, 6, 3);
  solid.wire([on(-1, half + 0.4), on(0, half + 0.4)], OTHER, 6, 3);
  solid.wire([on(1, front), on(0.34, front), [rim * 0.8 * ux, ring + 0.6, rim * 0.8 * uz]], CURRENT, 4, 4);
  solid.wire([on(-1, front), on(-0.34, front), [-rim * 0.8 * ux, ring + 0.6, -rim * 0.8 * uz]], OTHER, 4, 4);
  solid.wire([[0, half + 0.4, 0], [0, half + 2, 0]], STEEL, 5, 3);

  // ---- contacts
  if (c.split) {
    const gap = 0.16;
    solid.tube(ring - 0.7, ring + 0.6, rim, c.angle - Math.PI / 2 + gap, c.angle + Math.PI / 2 - gap, '#fbbf24');
    solid.tube(ring - 0.7, ring + 0.6, rim, c.angle + Math.PI / 2 + gap, c.angle + (3 * Math.PI) / 2 - gap, '#fb923c');
  } else {
    solid.tube(ring + 0.1, ring + 0.6, rim, 0, 2 * Math.PI, '#fbbf24');
    solid.tube(ring - 0.7, ring - 0.2, rim, 0, 2 * Math.PI, '#fb923c');
    solid.wire([[-rim * 0.7 * ux, ring + 0.6, -rim * 0.7 * uz], [-rim * 0.5 * ux, ring - 0.4, -rim * 0.5 * uz]], OTHER, 3, 3);
  }
  const low = -3.4;
  const [right, left] = c.split ? [ring, ring] : [ring + 0.35, ring - 0.45];
  solid.box([rim + 0.22, right, 0], [0.2, 0.2, 0.32], '#64748b');
  solid.box([-rim - 0.22, left, 0], [0.2, 0.2, 0.32], '#64748b');
  const lead = '#cbd5e1';
  solid.wire([[rim + 0.4, right, 0], [1.6, right, 0], [1.6, right, low]], lead, 2, 5);
  solid.wire([[-rim - 0.4, left, 0], [-1.6, left, 0], [-1.6, left, low]], lead, 2, 5);
  const [x1, y1] = solid.at([1.6, right, low]);
  const [x2, y2] = solid.at([-1.6, left, low]);
  const mx = (x1 + x2) / 2;
  const my = Math.min(y1, y2) - 0.4;
  const across: Layer[] = [line([[x1, y1], [x1, my], [mx + (c.motor ? 0.2 : 0.75), my]], lead, 2), line([[x2, y2], [x2, my], [mx - (c.motor ? 0.2 : 0.75), my]], lead, 2)];
  if (c.motor) {
    /* The long line of the cell is its positive end. A positive current comes
     * towards the reader down the side that starts on the right, so it went in
     * at the back, round from the left: that is where the positive end is. */
    const plus = c.volts >= 0 ? -1 : 1;
    across.push(line([[mx + 0.2 * plus, my - 0.65], [mx + 0.2 * plus, my + 0.65]], PALE, 2.5), line([[mx - 0.2 * plus, my - 0.34], [mx - 0.2 * plus, my + 0.34]], PALE, 4));
    if (show.names) across.push(words(mx + 0.62 * plus, my + 0.5, '+', PALE, 14));
  } else {
    across.push(...meter(mx, my, 0.75, c.volts, 'V'));
  }

  // ---- what is happening to it
  const flow = Math.sign(c.current);
  if (show.current && Math.abs(c.current) > 0.03) {
    for (const y of [-0.55, 0.1, 0.75]) {
      solid.head(on(1, y * half), [0, -flow, 0], 0.24, '#fff7d6');
      solid.head(on(-1, y * half), [0, flow, 0], 0.24, '#fff7d6');
    }
    // Seen end on, a wire is a dot or a cross.
    if (Math.abs(seen.yaw) < 14 && Math.abs(seen.pitch) < 14) {
      solid.flat([0, front - 3, 0], [...endOn(...solid.at(on(1, front)), 0.36, flow), ...endOn(...solid.at(on(-1, front)), 0.36, -flow)]);
    }
  }
  if (show.forces && Math.abs(c.current) > 0.03) {
    const size = 2.6 * c.current;
    const name = show.names && Math.abs(size) > 0.6 ? 'push' : '';
    solid.arrow(on(1, 0), [0, 0, size], PUSH, name);
    solid.arrow(on(-1, 0), [0, 0, -size], PUSH, name);
  }
  return [...solid.layers(), ...across];
}

/** A round meter with its nought in the middle. */
function meter(x: number, y: number, r: number, share: number, letter: string): Layer[] {
  const a = Math.PI / 2 - Math.max(-1, Math.min(1, share)) * 1.05;
  const tick = (b: number, from: number): Layer => line([[x + from * r * Math.cos(b), y + from * r * Math.sin(b)], [x + 0.92 * r * Math.cos(b), y + 0.92 * r * Math.sin(b)]], FAINT, 1.2);
  return [
    disc(x, y, r, '#0f1420', PALE, 1.8),
    ...[-1.05, -0.525, 0, 0.525, 1.05].map((b) => tick(Math.PI / 2 - b, b === 0 ? 0.68 : 0.78)),
    line([[x, y - 0.25 * r], [x + 0.72 * r * Math.cos(a), y - 0.25 * r + 0.95 * r * Math.sin(a)]], NORTH, 2.2),
    words(x, y - 0.58 * r, letter, FAINT, Math.max(9, 13 * Math.min(1, r))),
  ];
}

// ------------------------------------------------------------------ a magnet and a coil

export interface InductionPicture {
  /** Centimetres from the middle of the coil. */
  magnet: number;
  electromagnet: boolean;
  north: boolean;
  closed: boolean;
  /** −1 to 1, positive when the coil's own north end is on the right. */
  current: number;
  volts: number;
  /** −1 to 1, positive to the right. */
  push: number;
  /** How far on the electromagnet is, and which way round. */
  drive: number;
}

export function drawInduction(p: InductionPicture, show: Shown): Layer[] {
  const layers: Layer[] = [];
  const turns = 9;
  const long = 100 * COIL.length;
  const r = 100 * COIL.radius;
  const squash = 0.34;
  const xs = Array.from({ length: turns }, (_, i) => -long / 2 + ((i + 0.5) / turns) * long);
  const arc = (x: number, front: boolean, radius: number, tight: number): [number, number][] =>
    Array.from({ length: 19 }, (_, i) => {
      const a = (front ? -Math.PI / 2 : Math.PI / 2) + (i / 18) * Math.PI;
      // The front half of each turn leans forward to the start of the next.
      return [x + (front ? -1 : 1) * -squash * radius * Math.cos(a) * 0.55 + (front ? (i / 18) * tight : 0), radius * Math.sin(a)];
    });
  const pitch = long / turns;
  const wire = show.current && Math.abs(p.current) > 0.03 ? CURRENT : '#d6a04c';
  for (const x of xs) layers.push({ ...line(arc(x, false, r, 0), '#8a6a35', 3) } as Layer);

  if (p.electromagnet) {
    const at = 100 * ELECTROMAGNET_AT;
    const l = 50 * BAR.length;
    const w = 1.1;
    layers.push(closed([[at - l, -w * 0.75], [at + l, -w * 0.75], [at + l, w * 0.75], [at - l, w * 0.75]], STEEL));
    for (let i = 0; i < 10; i++) {
      const x = at - l + ((i + 0.5) / 10) * 2 * l;
      layers.push(line(arc(x, true, w, (2 * l) / 10), Math.abs(p.drive) > 0.02 ? CURRENT : '#8a6a35', 2.4));
    }
    const way = p.drive * (p.north ? 1 : -1);
    if (Math.abs(p.drive) > 0.02) {
      layers.push(words(at + l + 0.45, 0, way > 0 ? 'N' : 'S', way > 0 ? NORTH : SOUTH, 15, true), words(at - l - 0.45, 0, way > 0 ? 'S' : 'N', way > 0 ? SOUTH : NORTH, 15, true));
    }
    layers.push(words(at, -w - 0.7, Math.abs(p.drive) > 0.02 ? 'electromagnet: on' : 'electromagnet: off', FAINT, 12));
  } else {
    const l = 50 * BAR.length;
    const w = 100 * BAR.radius;
    const [right, left] = p.north ? [NORTH, SOUTH] : [SOUTH, NORTH];
    const x = p.magnet;
    layers.push(closed([[x - l, -w], [x, -w], [x, w], [x - l, w]], left), closed([[x, -w], [x + l, -w], [x + l, w], [x, w]], right));
    layers.push(words(x + l * 0.75, 0, p.north ? 'N' : 'S', '#ffffff', 16, true), words(x - l * 0.75, 0, p.north ? 'S' : 'N', '#ffffff', 16, true));
    if (show.forces && Math.abs(p.push) > 0.03) layers.push(arrow(x, w + 0.5, 3 * p.push, 0, PUSH, 3.5, 11));
  }

  for (const x of xs) layers.push(line(arc(x, true, r, pitch), wire, 3.4));
  if (show.current && Math.abs(p.current) > 0.03) {
    // North to the right means the front of each turn runs down.
    for (const x of xs) layers.push(headOn(x + pitch / 2 + squash * r * 0.55, 0, 0, -Math.sign(p.current), 0.2, '#fff7d6'));
    const end = long / 2 + 1.1;
    const [right, left] = p.current > 0 ? ['N', 'S'] : ['S', 'N'];
    layers.push(words(end - 0.6, r + 0.65, right, right === 'N' ? NORTH : SOUTH, 15, true), words(-end + 0.9, r + 0.65, left, left === 'N' ? NORTH : SOUTH, 15, true));
  }

  // ---- the circuit
  const y = -r - 2.6;
  const lead = '#cbd5e1';
  layers.push(line([[-long / 2 + pitch / 2, -r], [-long / 2 + pitch / 2, y], [-1.1, y]], lead, 2));
  const out = long / 2 + pitch / 2;
  if (p.closed) {
    layers.push(line([[1.1, y], [out, y], [out, -r]], lead, 2));
  } else {
    layers.push(line([[1.1, y], [out - 1, y]], lead, 2), line([[out - 1, y], [out - 0.35, y + 0.65]], NORTH, 2), line([[out, y], [out, -r]], lead, 2), disc(out - 1, y, 0.09, lead), disc(out, y, 0.09, lead));
  }
  layers.push(...meter(0, y, 1.1, p.volts, 'V'));
  return layers;
}

// ------------------------------------------------------------------ a loudspeaker

export interface SpeakerPicture {
  speaker: boolean;
  /** Where the cone is, in micrometres, and how far it ever goes. */
  moved: number;
  reach: number;
  /** Radians the sound is through, and the lag of the movement behind them. */
  phase: number;
  frequency: number;
  /** −1 to 1. */
  current: number;
  push: number;
}

/** Drawn this many centimetres for each micrometre, but never past a centimetre. */
const drawnMovement = (micrometres: number): number => 0.9 * Math.tanh(micrometres / 150);
export const AIR_SCALE = 15;

export function drawSpeaker(p: SpeakerPicture, show: Shown): Layer[] {
  const layers: Layer[] = [];
  const largest = drawnMovement(p.reach);
  const cone = p.reach > 0 ? (largest * p.moved) / p.reach : 0;

  // ---- air, as rows of dots that each move to and fro about one place
  const wave = (2 * Math.PI) / ((100 * SPEED_OF_SOUND) / p.frequency / AIR_SCALE);
  /* Moved far enough for the crowding to show: up to 60% closer together at the
   * middle of a compression. Real sound is a few parts in a million. */
  const air = Math.min(0.85, 0.6 / wave) * Math.tanh(p.reach / 60);
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < 42; i++) {
    for (let j = 0; j < 15; j++) {
      const rest = 3.7 + i * 0.25;
      const away = rest - 2.6;
      const phase = p.speaker ? p.phase - wave * away : p.phase + wave * away;
      xs.push(rest + air * Math.sin(phase));
      ys.push(-4.1 + j * 0.585 + (i % 2 ? 0.146 : -0.146));
    }
  }
  layers.push({ type: 'points', xs, ys, colour: '#7dd3fc', radius: 1.7, alpha: 0.8 });
  layers.push(words(8.3, -5, p.speaker ? 'sound goes out' : 'sound comes in', FAINT, 12));

  // ---- magnet: a ring, cut down the middle, with a pole up its centre
  layers.push(closed([[-8, -3], [-6.6, -3], [-6.6, 3], [-8, 3]], STEEL));
  layers.push(closed([[-6.6, 1.5], [-3.2, 1.5], [-3.2, 3], [-6.6, 3]], SOUTH), closed([[-6.6, -3], [-3.2, -3], [-3.2, -1.5], [-6.6, -1.5]], SOUTH));
  layers.push(closed([[-6.6, -0.7], [-3.2, -0.7], [-3.2, 0.7], [-6.6, 0.7]], NORTH));
  layers.push(words(-4.1, 2.25, 'S', '#ffffff', 15, true), words(-4.1, -2.25, 'S', '#ffffff', 15, true), words(-4.1, 0, 'N', '#ffffff', 15, true));
  if (show.field) {
    for (const x of [-4.9, -4.2, -3.5]) layers.push(arrow(x, 0.72, 0, 0.76, FIELD, 1.3, 6), arrow(x, -0.72, 0, -0.76, FIELD, 1.3, 6));
  }

  // ---- coil and cone, moving as one
  const x = cone;
  layers.push(line([[-5 + x, 1.1], [-1.2 + x, 1.1]], '#cbd5e1', 2), line([[-5 + x, -1.1], [-1.2 + x, -1.1]], '#cbd5e1', 2));
  for (let i = 0; i < 6; i++) layers.push(...endOn(-4.8 + i * 0.36 + x, 1.1, 0.17, p.current), ...endOn(-4.8 + i * 0.36 + x, -1.1, 0.17, -p.current));
  layers.push(closed([[-1.2 + x, 1.1], [2.4 + x, 4], [2.6 + x, 4], [-0.8 + x, 0.9], [-0.8 + x, -0.9], [2.6 + x, -4], [2.4 + x, -4], [-1.2 + x, -1.1]], '#475569'));
  layers.push(line([[-3.2, 3], [2.5, 5.1]], STEEL, 2), line([[-3.2, -3], [2.5, -5.1]], STEEL, 2), line([[2.5, 5.1], [2.5 + x, 4]], FAINT, 2), line([[2.5, -5.1], [2.5 + x, -4]], FAINT, 2));
  if (show.forces && Math.abs(p.push) > 0.03) layers.push(arrow(-3.9 + x, 1.1, 2.6 * p.push, 0, PUSH, 3.2, 10), arrow(-3.9 + x, -1.1, 2.6 * p.push, 0, PUSH, 3.2, 10));
  if (show.names) layers.push(words(-6.4, 3.6, 'magnet', FAINT, 12), words(-2.1, 1.75, 'coil', CURRENT, 12), words(0.2, 3.3, 'cone', FAINT, 12));
  return layers;
}

// ------------------------------------------------------------------ a transformer

export interface TransformerPicture {
  primary: number;
  secondary: number;
  dc: boolean;
  /** −1 to 1. */
  flux: number;
  first: number;
  second: number;
  /** Share of its full brightness. */
  glow: number;
  numbers: TransformerNumbers;
}

export function drawTransformer(p: TransformerPicture, show: Shown): Layer[] {
  const layers: Layer[] = [];
  const [w, h, t] = [4.2, 3.4, 1.15];
  layers.push(closed([[-w, -h], [w, -h], [w, h], [-w, h]], '#5b6478'), closed([[-w + t, -h + t], [w - t, -h + t], [w - t, h - t], [-w + t, h - t]], '#11141b'));
  // Laminations: thin sheets, so that the core itself is no use as a coil.
  for (const k of [0.33, 0.66]) {
    const d = k * t;
    layers.push(line([[-w + d, -h + d], [w - d, -h + d], [w - d, h - d], [-w + d, h - d], [-w + d, -h + d]], 'rgba(15,18,26,0.45)', 1));
  }
  if (show.field && Math.abs(p.flux) > 0.03) {
    const s = 1.5 * p.flux;
    const m = t / 2;
    layers.push(arrow(-w + m + 0.4, h - m, 0, 0, FIELD));
    for (const x of [-1.5, 1.5]) layers.push(arrow(x - s / 2, h - m, s, 0, FIELD, 3, 10), arrow(x + s / 2, -h + m, -s, 0, FIELD, 3, 10));
  }
  const winding = (x: number, turns: number, colour: string, current: number, side: number) => {
    const n = Math.max(2, Math.round(turns / 50));
    const top = Math.min(2.05, n * 0.16);
    for (let i = 0; i < n; i++) {
      const y = -top + ((i + 0.5) / n) * 2 * top;
      const lean = top / n;
      layers.push(line([[x - t / 2 - 0.22, y - lean], [x - t / 2 - 0.05, y - lean * 0.4], [x + t / 2 + 0.05, y + lean * 0.4], [x + t / 2 + 0.22, y + lean]], colour, Math.max(1.8, Math.min(4, 26 / n))));
    }
    if (show.current && Math.abs(current) > 0.04) layers.push(headOn(x, 0, Math.sign(current) * side, 0.12, 0.26, '#fff7d6'));
    return top;
  };
  const left = winding(-w + t / 2, p.primary, CURRENT, p.first, 1);
  const right = winding(w - t / 2, p.secondary, '#38bdf8', p.second, 1);

  // ---- the supply and the lamp
  const lead = '#cbd5e1';
  const a = -w - 2.6;
  const b = w + 2.6;
  layers.push(line([[-w - 0.22, left], [a, left], [a, 0.62]], lead, 2), line([[-w - 0.22, -left], [a, -left], [a, -0.62]], lead, 2));
  layers.push(line([[w + 0.22, right], [b, right], [b, 0.62]], lead, 2), line([[w + 0.22, -right], [b, -right], [b, -0.62]], lead, 2));
  if (p.dc) {
    layers.push(line([[a - 0.62, 0.22], [a + 0.62, 0.22]], PALE, 2.5), line([[a - 0.32, -0.22], [a + 0.32, -0.22]], PALE, 4), line([[a, 0.62], [a, 0.22]], lead, 2), line([[a, -0.22], [a, -0.62]], lead, 2), words(a - 0.85, 0.5, '+', PALE, 14));
  } else {
    layers.push(disc(a, 0, 0.62, '#0f1420', PALE, 1.8));
    layers.push(line(Array.from({ length: 21 }, (_, i): [number, number] => [a - 0.38 + i * 0.038, 0.22 * Math.sin((i / 10) * Math.PI)]), PALE, 1.8));
  }
  if (p.glow > 0.02) layers.push(disc(b, 0, 0.62 + 0.7 * Math.min(1, p.glow), `rgba(253,224,71,${(0.28 * Math.min(1, p.glow)).toFixed(3)})`, 'rgba(0,0,0,0)'));
  layers.push(disc(b, 0, 0.62, p.glow > 0.02 ? `rgba(253,224,71,${(0.25 + 0.7 * Math.min(1, p.glow)).toFixed(3)})` : '#0f1420', PALE, 1.8));
  const d = 0.44;
  layers.push(line([[b - d, -d], [b + d, d]], PALE, 1.6), line([[b - d, d], [b + d, -d]], PALE, 1.6));
  if (show.names) {
    layers.push(words(-w + t / 2, h + 0.55, `primary: ${p.primary} turns`, CURRENT, 13), words(w - t / 2, h + 0.55, `secondary: ${p.secondary} turns`, '#38bdf8', 13), words(0, -h - 0.55, 'iron core', FAINT, 12));
  }
  return layers;
}

// ------------------------------------------------------------------ the grid

export interface GridPicture {
  numbers: GridNumbers;
  generated: number;
  /** Seconds, for the dots. */
  t: number;
}

const kilovolts = (v: number): string => `${v >= 100 || Number.isInteger(v) ? v.toFixed(0) : v.toFixed(1)} kV`;

export function drawGrid(p: GridPicture, show: Shown): Layer[] {
  const layers: Layer[] = [];
  const { numbers: n } = p;
  const share = Math.min(1, n.wasted / Math.max(1e-9, n.generated));
  // From steel, through dull red, to bright.
  const hot = share < 0.02 ? '#94a3b8' : `rgb(${Math.round(148 + 107 * Math.min(1, share * 3))},${Math.round(163 - 90 * Math.min(1, share * 3))},${Math.round(184 - 130 * Math.min(1, share * 3))})`;

  // ---- power station
  layers.push(closed([[-13, -2], [-10.4, -2], [-10.4, 0.2], [-13, 0.2]], '#475569'));
  for (const x of [-12.6, -11.5]) layers.push(closed([[x, 0.2], [x + 0.75, 0.2], [x + 0.6, 1.5], [x + 0.7, 2.4], [x + 0.05, 2.4], [x + 0.15, 1.5]], '#64748b'));

  // ---- the two transformers: coils as tall as their turns
  const coils = (x: number, low: number, high: number, up: boolean, name: string) => {
    layers.push(closed([[x - 0.95, -2], [x + 0.95, -2], [x + 0.95, 1.2], [x - 0.95, 1.2]], '#1f2737'));
    const tall = (v: number) => 0.35 + 1.05 * Math.min(1, Math.log10(1 + v / 5) / Math.log10(81));
    const draw = (cx: number, size: number, colour: string) => {
      const k = Math.max(2, Math.round(size * 7));
      for (let i = 0; i < k; i++) {
        const y = -0.4 - size + ((i + 0.5) / k) * 2 * size;
        layers.push(line([[cx - 0.24, y - size / k / 2], [cx + 0.24, y + size / k / 2]], colour, 2.4));
      }
    };
    layers.push(line([[x, -1.85], [x, 1.05]], '#8b93a7', 4));
    draw(x - 0.52, up ? tall(low) : tall(high), CURRENT);
    draw(x + 0.52, up ? tall(high) : tall(low), '#38bdf8');
    if (show.names) layers.push(words(x, 1.65, name, PALE, 12));
  };
  coils(-7.2, p.generated, n.sent, true, 'step-up');
  coils(7.2, 0.23, n.arriving, false, 'step-down');

  // ---- pylons and the cables, which sag
  const tops = [-4.6, 0, 4.6];
  for (const x of tops) {
    layers.push(line([[x - 0.75, -2], [x, 3.4], [x + 0.75, -2]], '#64748b', 2), line([[x - 0.9, 2.3], [x + 0.9, 2.3]], '#64748b', 2.4));
    for (const y of [-1.1, 0, 1]) {
      const half = 0.75 * (1 - (y + 2) / 5.4);
      layers.push(line([[x - half, y], [x + half * 0.8, y + 0.9]], '#64748b', 1), line([[x + half, y], [x - half * 0.8, y + 0.9]], '#64748b', 1));
    }
  }
  const sag = (from: [number, number], to: [number, number], dip: number, s: number): [number, number] => [from[0] + s * (to[0] - from[0]), from[1] + s * (to[1] - from[1]) - 4 * dip * s * (1 - s)];
  const spans: [[number, number], [number, number], number][] = [];
  for (const [side, off] of [[0, -0.9], [1, 0.9]] as const) {
    const dy = side ? 0.9 : 0.35;
    spans.push([[-6.25, dy], [tops[0] + off, 2.3], 0.15]);
    spans.push([[tops[0] + off, 2.3], [tops[1] + off, 2.3], 0.8]);
    spans.push([[tops[1] + off, 2.3], [tops[2] + off, 2.3], 0.8]);
    spans.push([[tops[2] + off, 2.3], [6.25, dy], 0.15]);
  }
  for (const [from, to, dip] of spans) {
    layers.push(line(Array.from({ length: 13 }, (_, i) => sag(from, to, dip, i / 12)), hot, 2 + 3.5 * Math.min(1, share * 2.5)));
    if (show.current) {
      // Closer and quicker dots for a larger current.
      const count = Math.max(1, Math.min(12, Math.round(1.2 + n.amps / 90)));
      const speed = 0.12 + Math.min(0.5, n.amps / 2500);
      const at = Array.from({ length: count }, (_, i) => sag(from, to, dip, (i / count + p.t * speed) % 1));
      layers.push({ type: 'points', xs: at.map((q) => q[0]), ys: at.map((q) => q[1]), colour: CURRENT, radius: 2.6 });
    }
  }
  for (const [x0, x1] of [[-10.4, -8.15], [8.15, 10.2]]) layers.push(line([[x0, -0.2], [x1, -0.2]], '#94a3b8', 2.4), line([[x0, -0.75], [x1, -0.75]], '#94a3b8', 2.4));

  // ---- the town
  const lit = n.impossible ? '#334155' : '#fde047';
  for (const [x, y, s] of [[10.2, -2, 1], [11.35, -2, 1.25], [12.75, -2, 0.9]]) {
    layers.push(closed([[x, y], [x + s, y], [x + s, y + 0.95 * s], [x, y + 0.95 * s]], '#7c5c46'), closed([[x - 0.12, y + 0.95 * s], [x + s + 0.12, y + 0.95 * s], [x + s / 2, y + 1.6 * s]], '#9f5b4b'));
    layers.push(closed([[x + 0.2 * s, y + 0.38 * s], [x + 0.42 * s, y + 0.38 * s], [x + 0.42 * s, y + 0.66 * s], [x + 0.2 * s, y + 0.66 * s]], lit), closed([[x + 0.6 * s, y + 0.38 * s], [x + 0.82 * s, y + 0.38 * s], [x + 0.82 * s, y + 0.66 * s], [x + 0.6 * s, y + 0.66 * s]], lit));
  }
  layers.push(line([[-13.6, -2], [14, -2]], '#334155', 2));

  if (show.names) {
    layers.push(words(-11.4, -2.7, 'power station', FAINT, 12), words(12, -2.7, 'town', FAINT, 12));
    layers.push(words(-9.3, 0.3, kilovolts(p.generated), CURRENT, 12), words(0, 4.2, `${kilovolts(n.sent)} sent, ${kilovolts(n.arriving)} arriving`, '#38bdf8', 13), words(9.15, 0.3, '230 V', '#38bdf8', 12));
    layers.push(words(0, -2.7, `cables warmed by ${n.wasted < 10 ? n.wasted.toFixed(2) : n.wasted.toFixed(0)} MW`, share < 0.02 ? FAINT : '#fb7185', 13));
  }
  return layers;
}
