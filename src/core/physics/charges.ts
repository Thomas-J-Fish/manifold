/* Static electricity: charges on a board, charged balls on threads, a rubbed
 * rod, and a dome that charges until it sparks.
 *
 * The field is the sum of what each piece makes on its own, by Coulomb's law
 * for the spheres and, for a plate, by the closed form for a line of charge as
 * long as the plate is wide, summed across it. Nothing here moves charge about
 * on the surface of a piece when another comes near, so the board's spheres
 * behave like charged plastic balls and not like metal ones.
 *
 * The dome is different. A spark is decided by the strongest field in the gap,
 * and that depends on charge crowding to the near side, so both spheres there
 * are treated as metal: charges are placed inside them, image upon image, until
 * the dome is at one voltage and the other sphere is at none. That is the exact
 * answer, as a sum that settles quickly.
 *
 * Distances are in metres, charges in coulombs, unless a name says otherwise.
 */

import type { ValueSpec } from './circuit';

export const COULOMB = 8.9875517923e9;
export const ELECTRON_CHARGE = 1.602176634e-19;
/** Dry air stops insulating at about three million volts for each metre. */
export const BREAKDOWN = 3e6;

export type ChargeKind = 'sphere' | 'plate' | 'probe';

export interface ChargePiece {
  id: string;
  kind: ChargeKind;
  /** Centre, in centimetres. */
  x: number;
  y: number;
  /** For a plate: anticlockwise from the x axis, in degrees. */
  angle: number;
  /** Free to move, as though on ice. */
  free: boolean;
  label: string;
  values: Record<string, number>;
}

export interface ChargeSpec {
  kind: ChargeKind;
  name: string;
  blurb: string;
  values: ValueSpec[];
}

export const CHARGE_SPECS: ChargeSpec[] = [
  {
    kind: 'sphere',
    name: 'Charged sphere',
    blurb: 'A small charged ball. Outside it, the field is the same as if all the charge were at its centre.',
    values: [
      { key: 'charge', label: 'Charge', unit: 'nC', default: 20, min: -100, max: 100, step: 1 },
      { key: 'radius', label: 'Radius', unit: 'cm', default: 0.6, min: 0.2, max: 3, step: 0.1 },
      { key: 'mass', label: 'Mass', unit: 'g', default: 2, min: 0.1, max: 50, step: 0.1 },
    ],
  },
  {
    kind: 'plate',
    name: 'Charged plate',
    blurb: 'A flat square plate seen edge on, with its charge spread evenly over it.',
    values: [
      { key: 'charge', label: 'Charge', unit: 'nC', default: 50, min: -200, max: 200, step: 1 },
      { key: 'length', label: 'Length', unit: 'cm', default: 10, min: 2, max: 30, step: 0.5 },
    ],
  },
  {
    kind: 'probe',
    name: 'Test charge',
    blurb: 'A positive charge too small to disturb anything. The push on it shows the field where it is.',
    values: [{ key: 'charge', label: 'Charge', unit: 'nC', default: 1, min: 0.1, max: 5, step: 0.1 }],
  },
];

export const CHARGE_BY_KIND = new Map(CHARGE_SPECS.map((s) => [s.kind, s]));

export const chargeValues = (kind: ChargeKind): Record<string, number> =>
  Object.fromEntries((CHARGE_BY_KIND.get(kind)?.values ?? []).map((v) => [v.key, v.default]));

const PLATE_STRIPS = 40;
export const PROBE_RADIUS = 0.0025;

export const radiusOf = (p: ChargePiece): number =>
  p.kind === 'sphere' ? p.values.radius / 100 : p.kind === 'probe' ? PROBE_RADIUS : p.values.length / 200;

const coulombs = (p: ChargePiece): number => p.values.charge * 1e-9;

/** The middles of the strips a plate is made of. */
function strips(p: ChargePiece): { x: number; y: number }[] {
  const half = p.values.length / 200;
  const a = (p.angle * Math.PI) / 180;
  return Array.from({ length: PLATE_STRIPS }, (_, i) => {
    const s = ((i + 0.5) / PLATE_STRIPS) * 2 * half - half;
    return { x: p.x / 100 + s * Math.cos(a), y: p.y / 100 + s * Math.sin(a) };
  });
}

interface Vec {
  x: number;
  y: number;
}

/** The field of everything but `without` and the test charges, in newtons per coulomb. */
export function electricField(pieces: ChargePiece[], x: number, y: number, without = ''): Vec {
  const out = { x: 0, y: 0 };
  for (const p of pieces) {
    if (p.kind === 'probe' || p.id === without) continue;
    const q = coulombs(p);
    if (p.kind === 'sphere') {
      const rx = x - p.x / 100;
      const ry = y - p.y / 100;
      const r2 = rx * rx + ry * ry;
      const edge = radiusOf(p);
      if (r2 < edge * edge * 0.999) continue;
      const f = (COULOMB * q) / (r2 * Math.sqrt(r2));
      out.x += f * rx;
      out.y += f * ry;
    } else {
      const half = p.values.length / 200;
      const share = q / PLATE_STRIPS / (2 * half);
      const near = (2 * half) / PLATE_STRIPS;
      for (const s of strips(p)) {
        const rx = x - s.x;
        const ry = y - s.y;
        // Closer than a strip's width it is a strip, not a line.
        const r2 = Math.max(rx * rx + ry * ry, (near * near) / 8);
        const f = (2 * COULOMB * share * half) / (r2 * Math.sqrt(r2 + half * half));
        out.x += f * rx;
        out.y += f * ry;
      }
    }
  }
  return out;
}

/** Volts, counting a long way off as nought. */
export function electricPotential(pieces: ChargePiece[], x: number, y: number): number {
  let v = 0;
  for (const p of pieces) {
    if (p.kind === 'probe') continue;
    const q = coulombs(p);
    if (p.kind === 'sphere') {
      v += (COULOMB * q) / Math.max(radiusOf(p), Math.hypot(x - p.x / 100, y - p.y / 100));
    } else {
      const half = p.values.length / 200;
      const share = q / PLATE_STRIPS / (2 * half);
      const near = (2 * half) / PLATE_STRIPS / 3;
      for (const s of strips(p)) v += 2 * COULOMB * share * Math.asinh(half / Math.max(near, Math.hypot(x - s.x, y - s.y)));
    }
  }
  return v;
}

/** The push of everything else on one piece, in newtons. */
export function electricForce(pieces: ChargePiece[], p: ChargePiece): Vec {
  const q = coulombs(p);
  if (p.kind !== 'plate') {
    const e = electricField(pieces, p.x / 100, p.y / 100, p.id);
    return { x: q * e.x, y: q * e.y };
  }
  // A sphere is pushed by the whole plate, so the plate is pushed back by as
  // much. Adding up over its strips would only do its middle line.
  const total = { x: 0, y: 0 };
  for (const other of pieces) {
    if (other.kind !== 'sphere') continue;
    const e = electricField([p], other.x / 100, other.y / 100);
    total.x -= coulombs(other) * e.x;
    total.y -= coulombs(other) * e.y;
  }
  const plates = pieces.filter((other) => other.kind === 'plate');
  for (const s of strips(p)) {
    const e = electricField(plates, s.x, s.y, p.id);
    total.x += (q / PLATE_STRIPS) * e.x;
    total.y += (q / PLATE_STRIPS) * e.y;
  }
  return total;
}

// ------------------------------------------------------------------ field lines

export interface Path {
  xs: number[];
  ys: number[];
}

/**
 * Field lines, drawn the way they are defined: the number leaving a charge is
 * in proportion to it, they start evenly spaced, and each follows the field
 * from positive to negative or off the edge. Negative charges that have not had
 * their share are given the rest, traced backwards.
 */
export function electricLines(
  pieces: ChargePiece[],
  view: { xMin: number; xMax: number; yMin: number; yMax: number },
  most: number,
): Path[] {
  const sources = pieces.filter((p) => p.kind !== 'probe' && Math.abs(coulombs(p)) > 1e-13);
  if (!sources.length) return [];
  const largest = Math.max(...sources.map((p) => Math.abs(coulombs(p))));
  const share = (p: ChargePiece) => Math.max(1, Math.round((most * Math.abs(coulombs(p))) / largest));
  const width = view.xMax - view.xMin;
  const height = view.yMax - view.yMin;
  const step = Math.max(width, height) / 500;
  const inReach = (x: number, y: number) =>
    x > view.xMin - width && x < view.xMax + width && y > view.yMin - height && y < view.yMax + height;

  const trace = (x: number, y: number, way: 1 | -1): { path: Path; end: ChargePiece | null } => {
    const path: Path = { xs: [x], ys: [y] };
    const heading = (px: number, py: number): Vec | null => {
      const e = electricField(sources, px, py);
      const size = Math.hypot(e.x, e.y);
      return size > 0 ? { x: (way * e.x) / size, y: (way * e.y) / size } : null;
    };
    for (let i = 0; i < 4000; i++) {
      const a = heading(x, y);
      if (!a) break;
      const b = heading(x + (step / 2) * a.x, y + (step / 2) * a.y);
      if (!b) break;
      x += step * b.x;
      y += step * b.y;
      const end = sources.find((p) => coulombs(p) * way < 0 && touches(p, x, y, step));
      path.xs.push(x);
      path.ys.push(y);
      if (end) return { path, end };
      if (!inReach(x, y)) break;
    }
    return { path, end: null };
  };

  const lines: Path[] = [];
  const arrived = new Map<string, { x: number; y: number }[]>();
  for (const p of sources.filter((q) => coulombs(q) > 0)) {
    for (const s of startingPoints(p, share(p))) {
      const { path, end } = trace(s.x, s.y, 1);
      lines.push(path);
      if (end) arrived.set(end.id, [...(arrived.get(end.id) ?? []), { x: path.xs[path.xs.length - 1], y: path.ys[path.ys.length - 1] }]);
    }
  }
  for (const p of sources.filter((q) => coulombs(q) < 0)) {
    const got = arrived.get(p.id) ?? [];
    const wanted = share(p) - got.length;
    if (wanted <= 0) continue;
    // Into the widest gaps between the ones that came.
    const places = startingPoints(p, share(p));
    const room = (s: Vec) => Math.min(Infinity, ...got.map((g) => Math.hypot(g.x - s.x, g.y - s.y)));
    for (let i = 0; i < wanted; i++) {
      places.sort((a, b) => room(b) - room(a));
      const s = places.shift();
      if (!s) break;
      got.push(s);
      const { path } = trace(s.x, s.y, -1);
      // Turned round, so that every line runs the way the field does.
      lines.push({ xs: path.xs.reverse(), ys: path.ys.reverse() });
    }
  }
  return lines;
}

function touches(p: ChargePiece, x: number, y: number, step: number): boolean {
  if (p.kind === 'sphere') return Math.hypot(x - p.x / 100, y - p.y / 100) <= radiusOf(p);
  const a = (p.angle * Math.PI) / 180;
  const rx = x - p.x / 100;
  const ry = y - p.y / 100;
  const along = rx * Math.cos(a) + ry * Math.sin(a);
  const across = -rx * Math.sin(a) + ry * Math.cos(a);
  return Math.abs(along) <= p.values.length / 200 && Math.abs(across) <= step;
}

function startingPoints(p: ChargePiece, count: number): Vec[] {
  const cx = p.x / 100;
  const cy = p.y / 100;
  if (p.kind === 'sphere') {
    const r = radiusOf(p) * 1.0005;
    return Array.from({ length: count }, (_, i) => {
      const a = (2 * Math.PI * (i + 0.5)) / count;
      return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
    });
  }
  const a = (p.angle * Math.PI) / 180;
  const half = p.values.length / 200;
  const off = half / 60;
  const each = Math.ceil(count / 2);
  return Array.from({ length: count }, (_, i) => {
    const side = i < each ? 1 : -1;
    const n = side > 0 ? each : count - each;
    const k = side > 0 ? i : i - each;
    const s = ((k + 0.5) / n) * 2 * half - half;
    return { x: cx + s * Math.cos(a) - side * off * Math.sin(a), y: cy + s * Math.sin(a) + side * off * Math.cos(a) };
  });
}

// ------------------------------------------------------------------ letting go

const DRIFT_STEP = 0.002;
/** Speed is lost to the air over about this long, in seconds. */
const DRIFT_DRAG = 1.5;

export interface DriftRun {
  pieces: ChargePiece[];
  free: number[];
  /** x and y of each free piece in turn, in centimetres, for each step. */
  places: Float64Array[];
  speeds: Float64Array;
}

export const driftStep = DRIFT_STEP;

export function startDrifting(pieces: ChargePiece[]): DriftRun {
  const free = pieces.flatMap((p, i) => (p.free && p.kind !== 'plate' ? [i] : []));
  return {
    pieces,
    free,
    places: [Float64Array.from(free.flatMap((i) => [pieces[i].x, pieces[i].y]))],
    speeds: new Float64Array(2 * free.length),
  };
}

export function driftedPieces(run: DriftRun, step: number): ChargePiece[] {
  if (!run.free.length) return run.pieces;
  const row = run.places[Math.min(step, run.places.length - 1)];
  return run.pieces.map((p, i) => {
    const k = run.free.indexOf(i);
    return k < 0 ? p : { ...p, x: row[2 * k], y: row[2 * k + 1] };
  });
}

/** Carries the run on to `step`. Spheres that meet stop dead and stay together. */
export function driftTo(run: DriftRun, step: number, budget: number): boolean {
  const until = performance.now() + budget;
  const half = DRIFT_STEP / 2;
  while (run.places.length <= step) {
    const now = run.places[run.places.length - 1];
    if (!run.free.length) {
      run.places.push(now);
      continue;
    }
    // Leapfrog: half a push, a move, half a push.
    const pushAll = (row: Float64Array) => {
      const pieces = driftedPieces({ ...run, places: [row] }, 0);
      run.free.forEach((index, k) => {
        const p = pieces[index];
        const f = electricForce(pieces, p);
        const mass = p.kind === 'probe' ? 5e-5 : p.values.mass / 1000;
        run.speeds[2 * k] = (run.speeds[2 * k] + (half * f.x) / mass) * (1 - half / DRIFT_DRAG);
        run.speeds[2 * k + 1] = (run.speeds[2 * k + 1] + (half * f.y) / mass) * (1 - half / DRIFT_DRAG);
      });
    };
    pushAll(now);
    const next = Float64Array.from(now, (v, i) => v + 100 * DRIFT_STEP * run.speeds[i]);
    const pieces = driftedPieces({ ...run, places: [next] }, 0);
    run.free.forEach((index, k) => {
      const me = pieces[index];
      const hit = pieces.some((other, i) => {
        if (i === index || other.kind === 'probe') return false;
        if (other.kind === 'plate') return touches(other, me.x / 100, me.y / 100, radiusOf(me));
        return Math.hypot(me.x - other.x, me.y - other.y) / 100 < radiusOf(me) + radiusOf(other);
      });
      if (hit) {
        next[2 * k] = now[2 * k];
        next[2 * k + 1] = now[2 * k + 1];
        run.speeds[2 * k] = 0;
        run.speeds[2 * k + 1] = 0;
      }
    });
    pushAll(next);
    run.places.push(next);
    if (performance.now() > until) return run.places.length > step;
  }
  return true;
}

// ------------------------------------------------------------------ rubbing

/** A rod rubbed with a cloth. Polythene takes electrons from the cloth, and
 * acetate gives them up to it. */
export type RodKind = 'polythene' | 'acetate';

/** About the most a hand-held rod will carry, in electrons. */
export const ROD_FULL = 3e11;
/** Strokes for it to be two-thirds of the way there. */
const STROKES = 4;

/** Electrons moved after this many strokes: to the rod for polythene, from it
 * for acetate. The rod gains exactly what the cloth loses. */
export function electronsMoved(strokes: number): number {
  return ROD_FULL * (1 - Math.exp(-Math.max(0, strokes) / STROKES));
}

// ------------------------------------------------------------------ two balls on threads

export interface Hanging {
  /** Nanocoulombs. */
  left: number;
  right: number;
  /** Grams, each. */
  mass: number;
  /** Centimetres. */
  thread: number;
  apart: number;
}

export const HANGING_RADIUS = 0.007;
const G = 9.81;

export interface HangingRun {
  times: Float64Array;
  /** Angle of each thread from the vertical, in radians, outwards positive. */
  left: Float64Array;
  right: Float64Array;
  touching: boolean[];
}

const ballsAt = (h: Hanging, a: number, b: number) => {
  const l = h.thread / 100;
  const d = h.apart / 100;
  return { xa: -d / 2 - l * Math.sin(a), ya: -l * Math.cos(a), xb: d / 2 + l * Math.sin(b), yb: -l * Math.cos(b) };
};

/** The push between the balls, in newtons: positive when they repel. */
export function hangingForce(h: Hanging, a: number, b: number): number {
  const p = ballsAt(h, a, b);
  const r = Math.max(2 * HANGING_RADIUS, Math.hypot(p.xb - p.xa, p.yb - p.ya));
  return (COULOMB * h.left * h.right * 1e-18) / (r * r);
}

/**
 * Both threads from hanging straight down, as the charges are put on. Each is a
 * pendulum with the other ball's push added, and enough drag from the air to
 * settle in a few seconds. Plastic balls that touch stay touching.
 */
export function swingBalls(h: Hanging, seconds: number): HangingRun {
  const dt = 0.002;
  const n = Math.max(2, Math.round(seconds / dt) + 1);
  const run: HangingRun = { times: new Float64Array(n), left: new Float64Array(n), right: new Float64Array(n), touching: [] };
  const l = h.thread / 100;
  const m = h.mass / 1000;
  const drag = 1.6;
  let state = [0, 0, 0, 0];
  let stuck = false;
  const rate = (s: number[]): number[] => {
    const [a, b, va, vb] = s;
    const p = ballsAt(h, a, b);
    const rx = p.xb - p.xa;
    const ry = p.yb - p.ya;
    const r = Math.hypot(rx, ry);
    const f = hangingForce(h, a, b);
    // The push along each ball's own arc.
    const onRight = (f * (rx * Math.cos(b) + ry * Math.sin(b))) / r;
    const onLeft = (f * (rx * Math.cos(a) - ry * Math.sin(a))) / r;
    return [va, vb, (onLeft / m - G * Math.sin(a)) / l - drag * va, (onRight / m - G * Math.sin(b)) / l - drag * vb];
  };
  for (let i = 0; i < n; i++) {
    run.times[i] = i * dt;
    run.left[i] = state[0];
    run.right[i] = state[1];
    run.touching.push(stuck);
    if (stuck) continue;
    const k1 = rate(state);
    const k2 = rate(state.map((v, j) => v + (dt / 2) * k1[j]));
    const k3 = rate(state.map((v, j) => v + (dt / 2) * k2[j]));
    const k4 = rate(state.map((v, j) => v + dt * k3[j]));
    const next = state.map((v, j) => v + (dt / 6) * (k1[j] + 2 * k2[j] + 2 * k3[j] + k4[j]));
    const p = ballsAt(h, next[0], next[1]);
    if (Math.hypot(p.xb - p.xa, p.yb - p.ya) <= 2 * HANGING_RADIUS) {
      stuck = true;
      continue;
    }
    state = next;
  }
  return run;
}

// ------------------------------------------------------------------ a dome and a spark

export interface Dome {
  /** Centimetres. */
  dome: number;
  ball: number;
  gap: number;
  /** Charge delivered to the dome, in microamps. */
  current: number;
}

interface Image {
  x: number;
  q: number;
}

/**
 * The charges that stand in for the dome at one volt and the earthed ball at
 * none. Each makes the other sphere's voltage wrong by a little, which an image
 * inside that sphere puts right, and so on; every round is smaller.
 */
export function domeImages(d: Dome): { images: Image[]; onDome: number } {
  const R = d.dome / 100;
  const r = d.ball / 100;
  const D = R + r + d.gap / 100;
  const images: Image[] = [{ x: 0, q: R / COULOMB }];
  let onDome = images[0].q;
  let last = images[0];
  for (let i = 0; i < 400 && Math.abs(last.q) > 1e-7 * images[0].q; i++) {
    const inBall = { q: (-last.q * r) / (D - last.x), x: D - (r * r) / (D - last.x) };
    images.push(inBall);
    last = { q: (-inBall.q * R) / inBall.x, x: (R * R) / inBall.x };
    images.push(last);
    onDome += last.q;
  }
  return { images, onDome };
}

/** The strongest field in the gap for each volt on the dome: on the axis, at
 * the surface of whichever sphere is smaller. */
export function fieldPerVolt(d: Dome): { strongest: number; atDome: number; atBall: number } {
  const { images } = domeImages(d);
  const on = (x: number) => images.reduce((s, i) => s + (COULOMB * i.q * Math.sign(x - i.x)) / (x - i.x) ** 2, 0);
  const atDome = on(d.dome / 100);
  const atBall = on((d.dome + d.gap) / 100);
  return { strongest: Math.max(atDome, atBall), atDome, atBall };
}

export interface DomeState {
  volts: number;
  /** Coulombs on the dome. */
  charge: number;
  /** Sparks so far. */
  sparks: number;
  /** Seconds since the last one; Infinity before the first. */
  since: number;
  /** Volts at which it sparks. */
  limit: number;
}

/** Everything about the dome at one moment. Its voltage climbs steadily, since
 * the charge arrives steadily, until the field in the gap is too much for air. */
export function domeAt(d: Dome, seconds: number): DomeState {
  const capacitance = domeImages(d).onDome;
  const limit = BREAKDOWN / fieldPerVolt(d).strongest;
  const rate = (d.current * 1e-6) / capacitance;
  if (!(rate > 0)) return { volts: 0, charge: 0, sparks: 0, since: Infinity, limit };
  const period = limit / rate;
  const sparks = Math.floor(seconds / period + 1e-9);
  const since = seconds - sparks * period;
  return { volts: rate * since, charge: capacitance * rate * since, sparks, since: sparks ? since : Infinity, limit };
}

// ------------------------------------------------------------------ their settings

export type StaticView = 'rubbing' | 'hanging' | 'spark';

const charge = (key: string, label: string): ValueSpec => ({ key, label, unit: 'nC', default: 30, min: -60, max: 60, step: 1 });

export const STATIC_SETTINGS: Record<StaticView, ValueSpec[]> = {
  rubbing: [{ key: 'rate', label: 'Strokes', unit: 'per s', default: 1, min: 0, max: 3, step: 0.1 }],
  hanging: [
    charge('left', 'Charge on the left ball'),
    charge('right', 'Charge on the right ball'),
    { key: 'mass', label: 'Mass of each ball', unit: 'g', default: 0.2, min: 0.1, max: 5, step: 0.1 },
    { key: 'thread', label: 'Length of the threads', unit: 'cm', default: 20, min: 5, max: 40, step: 1 },
    { key: 'apart', label: 'Threads hung apart by', unit: 'cm', default: 6, min: 2, max: 20, step: 0.5 },
  ],
  spark: [
    { key: 'current', label: 'Charge arrives at', unit: 'µA', default: 1, min: 0, max: 10, step: 0.1 },
    { key: 'gap', label: 'Gap', unit: 'cm', default: 4, min: 1, max: 12, step: 0.5 },
    { key: 'dome', label: 'Radius of the dome', unit: 'cm', default: 12, min: 5, max: 20, step: 0.5 },
    { key: 'ball', label: 'Radius of the earthed ball', unit: 'cm', default: 4, min: 1, max: 10, step: 0.5 },
  ],
};

export const defaultStatic = (): Record<string, number> =>
  Object.fromEntries(Object.entries(STATIC_SETTINGS).flatMap(([view, list]) => list.map((v) => [`${view}.${v.key}`, v.default])));

export const hangingFrom = (values: Record<string, number>): Hanging => ({
  left: values['hanging.left'],
  right: values['hanging.right'],
  mass: values['hanging.mass'],
  thread: values['hanging.thread'],
  apart: values['hanging.apart'],
});

export const domeFrom = (values: Record<string, number>): Dome => ({
  dome: values['spark.dome'],
  ball: values['spark.ball'],
  gap: values['spark.gap'],
  current: values['spark.current'],
});

// ------------------------------------------------------------------ dials

export function chargeDial(
  pieces: ChargePiece[],
  id: string,
): { spec: ValueSpec; value: number; piece: ChargePiece; set: (v: number) => ChargePiece[] } | null {
  const dot = id.lastIndexOf('.');
  const piece = pieces.find((p) => p.id === id.slice(0, dot));
  if (!piece) return null;
  const key = id.slice(dot + 1);
  const replace = (next: ChargePiece) => pieces.map((p) => (p.id === piece.id ? next : p));
  if (key === 'x' || key === 'y') {
    return {
      spec: { key, label: key === 'x' ? 'Position' : 'Height', unit: 'cm', default: 0, min: -12, max: 12, step: 0.1 },
      value: piece[key],
      piece,
      set: (v) => replace({ ...piece, [key]: v }),
    };
  }
  const spec = CHARGE_BY_KIND.get(piece.kind)?.values.find((v) => v.key === key);
  if (!spec) return null;
  return {
    spec,
    value: piece.values[key] ?? spec.default,
    piece,
    set: (v) => replace({ ...piece, values: { ...piece.values, [key]: v } }),
  };
}
