/* A bench for light: ray boxes, mirrors and blocks of glass, seen from above.
 *
 * Every ray is followed exactly. Where it meets a surface it is turned by the
 * law of reflection and by Snell's law about the normal at that very point,
 * split between the two by Fresnel's equations, and carried on until it leaves
 * or is too faint to matter. Total internal reflection is not a special case:
 * it is what happens when Snell's law has no answer.
 *
 * A rough surface is a mirror made of small flat facets at different angles.
 * Each facet obeys the same law as a smooth mirror, which is the whole of the
 * difference between a mirror and a sheet of paper.
 *
 * Left out: polarisation (the split is the average of the two), interference,
 * and diffraction. The waves modes do those.
 *
 * Distances are in centimetres and angles in degrees.
 */

import type { ValueSpec } from './circuit';
import { dispersedIndex } from './waves';

export type OpticKind = 'box' | 'mirror' | 'block' | 'half' | 'prism' | 'lens' | 'screen';

export interface Optic {
  id: string;
  kind: OpticKind;
  x: number;
  y: number;
  /** Anticlockwise from the x axis: the way a ray box shines, or how far a piece is turned. */
  angle: number;
  label: string;
  values: Record<string, number>;
}

export interface OpticSpec {
  kind: OpticKind;
  name: string;
  blurb: string;
  values: ValueSpec[];
}

const LENGTH = (value: number, max = 25): ValueSpec => ({ key: 'length', label: 'Length', unit: 'cm', default: value, min: 1, max, step: 0.5 });
const INDEX: ValueSpec = { key: 'index', label: 'Refractive index', unit: '', default: 1.5, min: 1, max: 2.5, step: 0.01 };
const ABSORBS: ValueSpec = { key: 'absorbs', label: 'Absorbed in each cm', unit: '%', default: 0, min: 0, max: 60, step: 1 };

export const OPTIC_SPECS: OpticSpec[] = [
  {
    kind: 'box',
    name: 'Ray box',
    blurb: 'A lamp behind a comb of slits, so its light comes out as separate rays.',
    values: [
      { key: 'rays', label: 'Rays', unit: '', default: 1, min: 1, max: 15, step: 1 },
      { key: 'width', label: 'Width of the beam', unit: 'cm', default: 2, min: 0, max: 8, step: 0.1 },
      { key: 'spread', label: 'Spreads out by', unit: '°', default: 0, min: 0, max: 60, step: 1 },
      { key: 'white', label: 'White light', unit: '', default: 0, min: 0, max: 1, step: 1, toggle: 'Every colour at once. Glass bends blue more than red, so they come apart.' },
      { key: 'wavelength', label: 'Wavelength', unit: 'nm', default: 630, min: 400, max: 700, step: 1 },
    ],
  },
  {
    kind: 'mirror',
    name: 'Mirror',
    blurb: 'Reflects, and lets nothing through.',
    values: [
      LENGTH(10),
      { key: 'rough', label: 'Rough surface', unit: '', default: 0, min: 0, max: 1, step: 1, toggle: 'Made of small flat pieces at different angles. Each one still reflects like a mirror.' },
    ],
  },
  {
    kind: 'block',
    name: 'Rectangular block',
    blurb: 'Light slows down going in and speeds up again coming out.',
    values: [LENGTH(11), { key: 'width', label: 'Width', unit: 'cm', default: 6, min: 0.5, max: 15, step: 0.5 }, INDEX, ABSORBS],
  },
  {
    kind: 'half',
    name: 'Semicircular block',
    blurb: 'A ray aimed at the middle of the flat side meets the curved side head on, and is only bent once.',
    values: [{ key: 'radius', label: 'Radius', unit: 'cm', default: 5, min: 1, max: 10, step: 0.5 }, INDEX, ABSORBS],
  },
  {
    kind: 'prism',
    name: 'Prism',
    blurb: 'Two faces that are not parallel, so the second bends the light further instead of putting it back.',
    values: [{ key: 'length', label: 'Side', unit: 'cm', default: 8, min: 2, max: 15, step: 0.5 }, INDEX, ABSORBS],
  },
  {
    kind: 'lens',
    name: 'Glass lens',
    blurb: 'Real curved glass, so rays near its edge do not quite meet the rest.',
    values: [
      { key: 'focal', label: 'Focal length', unit: 'cm', default: 10, min: -30, max: 30, step: 0.5 },
      { key: 'height', label: 'Height', unit: 'cm', default: 7, min: 2, max: 14, step: 0.5 },
      INDEX,
    ],
  },
  { kind: 'screen', name: 'Screen', blurb: 'Stops the light, and shows where it lands.', values: [LENGTH(10)] },
];

export const OPTIC_BY_KIND = new Map(OPTIC_SPECS.map((s) => [s.kind, s]));

export const opticValues = (kind: OpticKind): Record<string, number> =>
  Object.fromEntries((OPTIC_BY_KIND.get(kind)?.values ?? []).map((v) => [v.key, v.default]));

/** What blocks are made of, with how strongly each separates colours. */
export const MEDIA = [
  { name: 'Air', index: 1, abbe: 0 },
  { name: 'Ice', index: 1.31, abbe: 57 },
  { name: 'Water', index: 1.33, abbe: 56 },
  { name: 'Perspex', index: 1.49, abbe: 58 },
  { name: 'Glass', index: 1.5, abbe: 60 },
  { name: 'Flint glass', index: 1.62, abbe: 36 },
  { name: 'Diamond', index: 2.42, abbe: 55 },
];

/** The spread of colours a material gives, from the nearest one that is known. */
const abbeOf = (index: number): number => MEDIA.reduce((best, m) => (Math.abs(m.index - index) < Math.abs(best.index - index) ? m : best), MEDIA[1]).abbe;

// ------------------------------------------------------------------ outlines

interface Vec {
  x: number;
  y: number;
}

/** A straight or a curved piece of outline. `out` points away from the glass. */
export type Edge =
  | { kind: 'line'; a: Vec; b: Vec; out: Vec }
  | { kind: 'arc'; centre: Vec; radius: number; from: number; sweep: number; /** +1 where the glass is on the centre's side. */ side: 1 | -1 };

const place = (o: Optic) => {
  const a = (o.angle * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return (u: number, v: number): Vec => ({ x: o.x + u * c - v * s, y: o.y + u * s + v * c });
};

const line = (a: Vec, b: Vec): Edge => {
  // Anticlockwise round the glass, so out is to the right of the way along.
  const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return { kind: 'line', a, b, out: { x: (b.y - a.y) / l, y: -(b.x - a.x) / l } };
};

const polygon = (points: Vec[]): Edge[] => points.map((p, i) => line(p, points[(i + 1) % points.length]));

/** Heights along a rough surface, the same every time it is drawn. */
function roughness(i: number): number {
  const v = Math.sin(i * 127.1 + 11.7) * 43758.5453;
  return (v - Math.floor(v) - 0.5) * 0.26;
}

/** A lens's own shape: half-thickness, and the radius of its faces. */
export function lensShape(o: Optic): { half: number; radius: number; thickness: number } {
  const half = o.values.height / 2;
  const f = o.values.focal || 1e6;
  // Equal faces: 1/f = 2(n − 1)/R. No face can be more than a half circle.
  const radius = Math.max(half * 1.02, Math.abs(2 * f * (o.values.index - 1))) || half * 1.02;
  const sag = radius - Math.sqrt(radius * radius - half * half);
  return { half, radius, thickness: f > 0 ? 2 * sag + 0.1 : 0.4 };
}

export function outline(o: Optic): Edge[] {
  const at = place(o);
  const turn = (o.angle * Math.PI) / 180;
  switch (o.kind) {
    case 'mirror':
    case 'screen': {
      const half = o.values.length / 2;
      if (o.kind === 'screen' || o.values.rough < 0.5) return [line(at(half, 0), at(-half, 0))];
      const n = Math.max(6, Math.round(o.values.length / 0.45));
      const points = Array.from({ length: n + 1 }, (_, i) => at(half - (i / n) * 2 * half, roughness(i)));
      return points.slice(1).map((p, i) => line(points[i], p));
    }
    case 'block': {
      const l = o.values.length / 2;
      const w = o.values.width / 2;
      return polygon([at(-l, -w), at(l, -w), at(l, w), at(-l, w)]);
    }
    case 'prism': {
      const a = o.values.length;
      const h = (a * Math.sqrt(3)) / 2;
      return polygon([at(-a / 2, -h / 3), at(a / 2, -h / 3), at(0, (2 * h) / 3)]);
    }
    case 'half': {
      // The flat side faces the way the block is turned.
      const r = o.values.radius;
      return [line(at(0, -r), at(0, r)), { kind: 'arc', centre: at(0, 0), radius: r, from: turn + Math.PI / 2, sweep: Math.PI, side: 1 }];
    }
    case 'lens': {
      const { half, radius, thickness } = lensShape(o);
      const angle = Math.asin(half / radius);
      const t = thickness / 2;
      if (o.values.focal > 0) {
        return [
          { kind: 'arc', centre: at(t - radius, 0), radius, from: turn - angle, sweep: 2 * angle, side: 1 },
          { kind: 'arc', centre: at(radius - t, 0), radius, from: turn + Math.PI - angle, sweep: 2 * angle, side: 1 },
        ];
      }
      const sag = radius - Math.sqrt(radius * radius - half * half);
      return [
        { kind: 'arc', centre: at(t + radius, 0), radius, from: turn + Math.PI - angle, sweep: 2 * angle, side: -1 },
        line(at(t + sag, half), at(-t - sag, half)),
        { kind: 'arc', centre: at(-t - radius, 0), radius, from: turn - angle, sweep: 2 * angle, side: -1 },
        line(at(-t - sag, -half), at(t + sag, -half)),
      ];
    }
    default:
      return [];
  }
}

/** The same outline as points to draw. */
export function outlinePoints(o: Optic): Vec[] {
  const out: Vec[] = [];
  const edges = outline(o);
  // A concave lens's arcs run the other way about their centres.
  for (const e of edges) {
    if (e.kind === 'line') {
      out.push(e.a, e.b);
      continue;
    }
    const n = 28;
    const points = Array.from({ length: n + 1 }, (_, i) => {
      const a = e.from + (i / n) * e.sweep;
      return { x: e.centre.x + e.radius * Math.cos(a), y: e.centre.y + e.radius * Math.sin(a) };
    });
    out.push(...(e.side < 0 ? points.reverse() : points));
  }
  return out;
}

// ------------------------------------------------------------------ following a ray

/** One straight run of a ray. */
export interface Leg {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** What is left of it at the start and at the end, from 1. */
  strength: number;
  ending: number;
  wavelength: number;
  /** Ran off the board, with nothing in the way. */
  open: boolean;
}

/** A meeting of a ray and a surface. Angles are from the normal. */
export interface Meeting {
  x: number;
  y: number;
  /** Towards the side the ray came from. */
  nx: number;
  ny: number;
  incidence: number;
  /** NaN where there is none. */
  reflection: number;
  refraction: number;
  n1: number;
  n2: number;
  optic: string;
  total: boolean;
  /** Share reflected. */
  share: number;
  incoming: Vec;
  reflected: Vec | null;
  refracted: Vec | null;
}

export interface RayTrace {
  legs: Leg[];
  /** Along the ray's brighter path only. */
  meetings: Meeting[];
  /** Corners of the brighter path, and how long light has taken to each, in
   * centimetres of air. */
  path: { x: number; y: number; time: number }[];
  /** Where it landed on a screen. */
  spots: { x: number; y: number; wavelength: number }[];
}

const FAR = 400;

function meet(p: Vec, d: Vec, e: Edge): { t: number; n: Vec } | null {
  if (e.kind === 'line') {
    const ex = e.b.x - e.a.x;
    const ey = e.b.y - e.a.y;
    const cross = d.x * ey - d.y * ex;
    if (Math.abs(cross) < 1e-12) return null;
    const t = ((e.a.x - p.x) * ey - (e.a.y - p.y) * ex) / cross;
    const s = ((e.a.x - p.x) * d.y - (e.a.y - p.y) * d.x) / cross;
    return t > 1e-6 && s >= -1e-9 && s <= 1 + 1e-9 ? { t, n: e.out } : null;
  }
  const rx = p.x - e.centre.x;
  const ry = p.y - e.centre.y;
  const b = rx * d.x + ry * d.y;
  const inside = b * b - (rx * rx + ry * ry - e.radius * e.radius);
  if (inside < 0) return null;
  const root = Math.sqrt(inside);
  for (const t of [-b - root, -b + root]) {
    if (t <= 1e-6) continue;
    const x = rx + t * d.x;
    const y = ry + t * d.y;
    let a = Math.atan2(y, x) - e.from;
    a -= 2 * Math.PI * Math.floor(a / (2 * Math.PI));
    if (a <= e.sweep + 1e-9) return { t, n: { x: (e.side * x) / e.radius, y: (e.side * y) / e.radius } };
  }
  return null;
}

/** Fresnel's equations, averaged over the two polarisations. */
export function reflectedShare(cosIn: number, cosOut: number, n1: number, n2: number): number {
  const s = (n1 * cosIn - n2 * cosOut) / (n1 * cosIn + n2 * cosOut);
  const p = (n1 * cosOut - n2 * cosIn) / (n1 * cosOut + n2 * cosIn);
  return (s * s + p * p) / 2;
}

/**
 * Follows one ray. With `partial` the fainter branch at each surface is
 * followed too; without, light only goes the way most of it goes.
 */
export function followRay(optics: Optic[], from: Vec, way: Vec, wavelength: number, partial: boolean): RayTrace {
  const bodies = optics.filter((o) => o.kind !== 'box').map((o) => ({ o, edges: outline(o) }));
  const trace: RayTrace = { legs: [], meetings: [], path: [{ ...from, time: 0 }], spots: [] };

  const go = (p: Vec, d: Vec, strength: number, inside: Optic | null, main: boolean, time: number, depth: number): void => {
    let best: { t: number; n: Vec; o: Optic } | null = null;
    for (const { o, edges } of bodies) {
      for (const e of edges) {
        const m = meet(p, d, e);
        if (m && (!best || m.t < best.t)) best = { ...m, o };
      }
    }
    const index = inside ? dispersedIndex(inside.values.index, abbeOf(inside.values.index), wavelength) : 1;
    const run = best ? best.t : FAR;
    const lost = inside?.values.absorbs ? (1 - inside.values.absorbs / 100) ** run : 1;
    const end = { x: p.x + run * d.x, y: p.y + run * d.y };
    const ending = strength * lost;
    trace.legs.push({ x0: p.x, y0: p.y, x1: end.x, y1: end.y, strength, ending, wavelength, open: !best });
    const later = time + run * index;
    if (main) trace.path.push({ ...end, time: later });
    if (!best || depth > 14 || ending < 0.004) return;

    const { o } = best;
    const against = d.x * best.n.x + d.y * best.n.y < 0;
    const n = against ? best.n : { x: -best.n.x, y: -best.n.y };
    const cosIn = -(d.x * n.x + d.y * n.y);
    const incidence = (Math.acos(Math.min(1, cosIn)) * 180) / Math.PI;
    const back = { x: d.x + 2 * cosIn * n.x, y: d.y + 2 * cosIn * n.y };
    const seen: Meeting = {
      x: end.x, y: end.y, nx: n.x, ny: n.y, incidence, reflection: NaN, refraction: NaN, n1: index, n2: index, optic: o.id, total: false, share: 1, incoming: d, reflected: null, refracted: null,
    };
    if (o.kind === 'screen') {
      trace.spots.push({ ...end, wavelength });
      return;
    }
    if (o.kind === 'mirror') {
      if (main) trace.meetings.push({ ...seen, reflection: incidence, reflected: back });
      go(end, back, ending, inside, main, later, depth + 1);
      return;
    }
    const entering = against;
    const n1 = index;
    const n2 = entering ? dispersedIndex(o.values.index, abbeOf(o.values.index), wavelength) : 1;
    const ratio = n1 / n2;
    const sin2 = ratio * ratio * (1 - cosIn * cosIn);
    if (sin2 >= 1) {
      if (main) trace.meetings.push({ ...seen, n1, n2, reflection: incidence, reflected: back, total: true });
      go(end, back, ending, inside, main, later, depth + 1);
      return;
    }
    const cosOut = Math.sqrt(1 - sin2);
    const on = { x: ratio * d.x + (ratio * cosIn - cosOut) * n.x, y: ratio * d.y + (ratio * cosIn - cosOut) * n.y };
    const share = reflectedShare(cosIn, cosOut, n1, n2);
    if (main) {
      trace.meetings.push({ ...seen, n1, n2, reflection: incidence, refraction: (Math.acos(cosOut) * 180) / Math.PI, share, reflected: back, refracted: on });
    }
    go(end, on, partial ? ending * (1 - share) : ending, entering ? o : null, main, later, depth + 1);
    if (partial && ending * share > 0.004) go(end, back, ending * share, inside, false, later, depth + 1);
  };
  go(from, way, 1, null, true, 0, 0);
  return trace;
}

/** Where each ray leaves a box, and which way, from one edge of the beam to the other. */
export function raysFrom(box: Optic, count = Math.round(box.values.rays)): { from: Vec; way: Vec; late: number }[] {
  const at = place(box);
  const turn = (box.angle * Math.PI) / 180;
  const spread = (box.values.spread * Math.PI) / 180;
  const width = box.values.width;
  return Array.from({ length: count }, (_, i) => {
    const s = count > 1 ? i / (count - 1) - 0.5 : 0;
    const a = turn + s * spread;
    const from = at(0, s * width);
    // From a point behind the slits, the outer rays have come further.
    const behind = spread > 1e-6 ? width / 2 / Math.tan(spread / 2) : 0;
    return { from, way: { x: Math.cos(a), y: Math.sin(a) }, late: spread > 1e-6 ? Math.hypot(behind, s * width) - behind : 0 };
  });
}

/** The colours white light is made of here, red to violet. */
export const WHITE = [680, 650, 620, 600, 580, 560, 540, 520, 500, 480, 460, 440, 420];

/**
 * The surface the angles are measured at: the first the middle ray meets, or the
 * flat side of a semicircular block when it has gone straight in through the
 * curved one, which is what a semicircular block is for.
 */
export function firstMeeting(optics: Optic[], box: Optic): Meeting | null {
  const [middle] = raysFrom({ ...box, values: { ...box.values, spread: 0 } }, 1);
  const [first, second] = followRay(optics, middle.from, middle.way, box.values.white >= 0.5 ? 589 : box.values.wavelength, false).meetings;
  const half = first && first.incidence < 1 && second?.optic === first.optic ? optics.find((o) => o.id === first.optic && o.kind === 'half') : undefined;
  if (half && Math.abs(Math.hypot(first.x - half.x, first.y - half.y) - half.values.radius) < 1e-3) return second;
  return first ?? null;
}

/**
 * The box moved round so that its middle ray meets the same point at another
 * angle, on the same side of the normal, as a student would move a real one.
 */
export function aimAt(optics: Optic[], box: Optic, incidence: number): Optic {
  const hit = firstMeeting(optics, box);
  if (!hit) return box;
  const away = Math.hypot(hit.x - box.x, hit.y - box.y);
  const cross = hit.nx * -hit.incoming.y - hit.ny * -hit.incoming.x;
  const side = cross >= 0 ? 1 : -1;
  const a = Math.atan2(hit.ny, hit.nx) + (side * incidence * Math.PI) / 180;
  return { ...box, x: hit.x + away * Math.cos(a), y: hit.y + away * Math.sin(a), angle: (((a + Math.PI) * 180) / Math.PI) % 360 };
}

/**
 * Wavefronts: for each crest, the places it has reached along every ray at the
 * same moment, joined up. Nothing is assumed about how a wave bends. It bends
 * because the end already in the glass has gone less far.
 */
export function wavefronts(optics: Optic[], box: Optic, apart: number, shift: number, until: number): Vec[][] {
  const count = 41;
  const wavelength = box.values.white >= 0.5 ? 589 : box.values.wavelength;
  const traces = raysFrom(box, count).map((r) => ({ late: r.late, path: followRay(optics, r.from, r.way, wavelength, false).path }));
  const fronts: Vec[][] = [];
  for (let time = ((shift % apart) + apart) % apart; time < until; time += apart) {
    let current: Vec[] = [];
    const cut = () => {
      if (current.length > 2) fronts.push(current);
      current = [];
    };
    for (const { path, late } of traces) {
      const t = time - late;
      const i = path.findIndex((p) => p.time > t);
      if (t < 0 || i < 1) {
        cut();
        continue;
      }
      const a = path[i - 1];
      const b = path[i];
      const s = (t - a.time) / (b.time - a.time);
      const here = { x: a.x + s * (b.x - a.x), y: a.y + s * (b.y - a.y) };
      const last = current[current.length - 1];
      if (last && Math.hypot(here.x - last.x, here.y - last.y) > 1.2) cut();
      current.push(here);
    }
    cut();
  }
  return fronts;
}

// ------------------------------------------------------------------ dials

const INCIDENCE: ValueSpec = { key: 'incidence', label: 'Angle of incidence', unit: '°', default: 40, min: 0, max: 85, step: 1 };

export function opticDial(optics: Optic[], id: string): { spec: ValueSpec; value: number; optic: Optic; set: (v: number) => Optic[] } | null {
  const dot = id.lastIndexOf('.');
  const optic = optics.find((o) => o.id === id.slice(0, dot));
  if (!optic) return null;
  const key = id.slice(dot + 1);
  const replace = (next: Optic) => optics.map((o) => (o.id === optic.id ? next : o));
  if (key === 'incidence' && optic.kind === 'box') {
    return { spec: INCIDENCE, value: firstMeeting(optics, optic)?.incidence ?? 0, optic, set: (v) => replace(aimAt(optics, optic, v)) };
  }
  if (key === 'angle') {
    return { spec: { key, label: 'Turned by', unit: '°', default: 0, min: -180, max: 180, step: 1 }, value: optic.angle, optic, set: (v) => replace({ ...optic, angle: v }) };
  }
  if (key === 'x' || key === 'y') {
    return { spec: { key, label: key === 'x' ? 'Position' : 'Height', unit: 'cm', default: 0, min: -15, max: 15, step: 0.1 }, value: optic[key], optic, set: (v) => replace({ ...optic, [key]: v }) };
  }
  const spec = OPTIC_BY_KIND.get(optic.kind)?.values.find((v) => v.key === key);
  if (!spec) return null;
  return { spec, value: optic.values[key] ?? spec.default, optic, set: (v) => replace({ ...optic, values: { ...optic.values, [key]: v } }) };
}

// ------------------------------------------------------------------ the thin lens

export interface LensImage {
  /** Centimetres beyond the lens; negative for a virtual image on the object's side. */
  v: number;
  /** Times the size of the object, negative for upside down. */
  magnification: number;
  real: boolean;
  /** The object is at the focus: the rays leave parallel and never meet. */
  none: boolean;
}

/** 1/f = 1/u + 1/v, with a virtual image on the same side as the object. */
export function lensImage(focal: number, object: number): LensImage {
  const power = 1 / focal - 1 / object;
  if (Math.abs(power) < 1e-6) return { v: Infinity, magnification: Infinity, real: false, none: true };
  const v = 1 / power;
  return { v, magnification: -v / object, real: v > 0, none: false };
}

export interface Drawn {
  points: Vec[];
  /** Where a ray only seems to have come from. */
  dashed: boolean;
  /** Which of the three rays: along the axis first, through the middle, through the focus. */
  which: 0 | 1 | 2;
}

/**
 * The rays a student is taught to draw from the top of an object at −u, height
 * h, through a lens at nought: one in parallel to the axis, which leaves
 * through the focus or as though from it; one through the middle, which goes
 * straight on; and one through the other focus, which leaves parallel.
 */
export function principalRays(focal: number, object: number, height: number, reach: number): Drawn[] {
  const image = lensImage(focal, object);
  const out: Drawn[] = [];
  const add = (which: 0 | 1 | 2, atLens: number, slope: number) => {
    out.push({ which, dashed: false, points: [{ x: -object, y: height }, { x: 0, y: atLens }, { x: reach, y: atLens + slope * reach }] });
    // A diverging fan is traced back to where it seems to start.
    if (!image.none && !image.real) out.push({ which, dashed: true, points: [{ x: 0, y: atLens }, { x: image.v, y: atLens + slope * image.v }] });
  };
  add(0, height, -height / focal);
  add(1, 0, -height / object);
  // Aimed at (or for a concave lens, at the far) focus. With the object inside
  // the focus of a convex lens it is drawn as though it had come from there.
  if (Math.abs(object - focal) > 1e-6) {
    const atLens = (-height * focal) / (object - focal);
    if (Math.abs(atLens) < 6 * Math.abs(height)) add(2, atLens, 0);
  }
  return out;
}
