/* Earthquake waves through the Earth.
 *
 * The speeds are PREM's (Dziewonski and Anderson, 1981), the standard average
 * Earth: a short polynomial in depth for each layer, with the ocean left off.
 * The Earth is cut into thin shells with one speed each, and a ray crosses a
 * shell in a straight line, turning at each boundary by Snell's law. In a
 * sphere that law says one number, p = r sin i / v, stays the same all the way
 * along, so the ray bottoms where r/v has fallen to p and comes up as it went
 * down.
 *
 * S waves stop at the outer core, because their speed there is nothing: a
 * liquid cannot be sheared. P waves slow down sharply going in and are bent
 * steeply downwards, which is why there is a ring of the surface that none of
 * them reaches. Neither is put in; both come out.
 *
 * Left out: waves that change from one kind to the other at a boundary, echoes
 * from the core, and waves that creep round its edge. That creeping is why real
 * records of P fade out nearer 104° than the 98° found here.
 */

export const EARTH = 6371;
export const CORE = 3480;
export const INNER_CORE = 1221.5;

export type WaveKind = 'P' | 'S';

interface Layer {
  /** Outer radius, in kilometres. */
  top: number;
  p: number[];
  s: number[];
}

/** From the middle outwards. Coefficients of powers of r/6371, in km/s. */
const LAYERS: Layer[] = [
  { top: 1221.5, p: [11.2622, 0, -6.364], s: [3.6678, 0, -4.4475] },
  { top: 3480, p: [11.0487, -4.0362, 4.8023, -13.5732], s: [0] },
  { top: 3630, p: [15.3891, -5.3181, 5.5242, -2.5514], s: [6.9254, 1.4672, -2.0834, 0.9783] },
  { top: 5600, p: [24.952, -40.4673, 51.4832, -26.6419], s: [11.1671, -13.7818, 17.4575, -9.2777] },
  { top: 5701, p: [29.2766, -23.6027, 5.5242, -2.5514], s: [22.3459, -17.2473, -2.0834, 0.9783] },
  { top: 5771, p: [19.0957, -9.8672], s: [9.9839, -4.9324] },
  { top: 5971, p: [39.7027, -32.6166], s: [22.3512, -18.5856] },
  { top: 6151, p: [20.3926, -12.2569], s: [8.9496, -4.4597] },
  { top: 6346.6, p: [4.1875, 3.9382], s: [2.1519, 2.3481] },
  { top: 6356, p: [6.8], s: [3.9] },
  { top: 6371, p: [5.8], s: [3.2] },
];

/** Speed at a radius, just below it where two layers meet. Kilometres a second. */
export function speedAt(kind: WaveKind, radius: number): number {
  const layer = LAYERS.find((l) => radius <= l.top) ?? LAYERS[LAYERS.length - 1];
  const x = radius / EARTH;
  return (kind === 'P' ? layer.p : layer.s).reduceRight((sum, c) => sum * x + c, 0);
}

/** Radii of the shells, from the surface to the middle, with every boundary among them. */
const SHELLS: number[] = (() => {
  const radii = new Set<number>([0]);
  let below = 0;
  for (const l of LAYERS) {
    const n = Math.max(1, Math.ceil((l.top - below) / 25));
    for (let i = 1; i <= n; i++) radii.add(below + ((l.top - below) * i) / n);
    below = l.top;
  }
  return [...radii].sort((a, b) => b - a);
})();
const MIDDLES = SHELLS.slice(1).map((r, i) => (r + SHELLS[i]) / 2);
const SPEEDS: Record<WaveKind, number[]> = { P: MIDDLES.map((r) => speedAt('P', r)), S: MIDDLES.map((r) => speedAt('S', r)) };

export interface EarthRay {
  kind: WaveKind;
  /** Radians round from the earthquake, kilometres from the middle, and seconds, at each corner. */
  angle: number[];
  radius: number[];
  time: number[];
  /** Where it comes up, in degrees from the earthquake, or null if it never does. */
  arrives: number | null;
  /** Deepest part of the Earth it went through. */
  through: 'mantle' | 'outer core' | 'inner core';
}

/** One ray leaving the earthquake at this angle from straight down. */
export function earthRay(kind: WaveKind, takeOff: number): EarthRay {
  const speeds = SPEEDS[kind];
  const p = (EARTH * Math.sin((takeOff * Math.PI) / 180)) / speeds[0];
  const ray: EarthRay = { kind, angle: [0], radius: [EARTH], time: [0], arrives: null, through: 'mantle' };
  let angle = 0;
  let time = 0;
  let shell = 0;
  // ---- down
  for (; shell < speeds.length; shell++) {
    const v = speeds[shell];
    const outer = SHELLS[shell];
    const inner = SHELLS[shell + 1];
    if (v <= 0) return ray;
    if (outer <= CORE + 1e-6) ray.through = outer <= INNER_CORE + 1e-6 ? 'inner core' : 'outer core';
    const nearest = p * v;
    // Too shallow to get into this shell at all: turned back at its top.
    if (nearest >= outer) break;
    if (nearest >= inner) {
      // Bottoms here: straight across the shell and back out of its top.
      angle += 2 * Math.acos(nearest / outer);
      time += (2 * Math.sqrt(outer * outer - nearest * nearest)) / v;
      ray.angle.push(angle);
      ray.radius.push(outer);
      ray.time.push(time);
      break;
    }
    angle += Math.acos(nearest / outer) - Math.acos(inner > 0 ? nearest / inner : 0);
    time += (Math.sqrt(outer * outer - nearest * nearest) - Math.sqrt(inner * inner - nearest * nearest)) / v;
    ray.angle.push(angle);
    ray.radius.push(inner);
    ray.time.push(time);
  }
  if (shell === speeds.length) angle += p < 1e-9 ? Math.PI : 0;
  // ---- and up again, as it came
  for (let k = shell - 1; k >= 0; k--) {
    const v = speeds[k];
    const outer = SHELLS[k];
    const inner = SHELLS[k + 1];
    const nearest = p * v;
    angle += Math.acos(nearest / outer) - Math.acos(inner > 0 ? nearest / inner : 0);
    time += (Math.sqrt(outer * outer - nearest * nearest) - Math.sqrt(Math.max(0, inner * inner - nearest * nearest))) / v;
    ray.angle.push(angle);
    ray.radius.push(outer);
    ray.time.push(time);
  }
  ray.arrives = (angle * 180) / Math.PI;
  return ray;
}

interface Arrival {
  distance: number;
  time: number;
  through: EarthRay['through'];
}

const TABLES = new Map<WaveKind, Arrival[]>();

/** Where and when rays of every steepness come up, in order of steepness. */
function arrivals(kind: WaveKind): Arrival[] {
  const known = TABLES.get(kind);
  if (known) return known;
  const table: Arrival[] = [];
  for (let a = 90; a > 0; a -= 0.05) {
    const ray = earthRay(kind, a);
    if (ray.arrives !== null) table.push({ distance: ray.arrives, time: ray.time[ray.time.length - 1], through: ray.through });
  }
  TABLES.set(kind, table);
  return table;
}

/**
 * When the first wave of this kind arrives this far round, in seconds, or null
 * where none does. The faint one through the inner core counts only if asked.
 */
export function firstArrival(kind: WaveKind, degrees: number, inner = false): number | null {
  const table = arrivals(kind);
  let best: number | null = null;
  for (let i = 1; i < table.length; i++) {
    const a = table[i - 1];
    const b = table[i];
    if (a.through !== b.through || (!inner && a.through === 'inner core')) continue;
    if ((a.distance - degrees) * (b.distance - degrees) > 0 || a.distance === b.distance) continue;
    const s = (degrees - a.distance) / (b.distance - a.distance);
    const t = a.time + s * (b.time - a.time);
    if (best === null || t < best) best = t;
  }
  return best;
}

/** The ring that P waves miss, and where S waves stop: degrees from the earthquake. */
export function shadows(): { pFrom: number; pTo: number; sFrom: number } {
  const p = arrivals('P');
  const s = arrivals('S');
  return {
    pFrom: Math.max(...p.filter((a) => a.through === 'mantle').map((a) => a.distance)),
    pTo: Math.min(...p.filter((a) => a.through === 'outer core').map((a) => a.distance)),
    sFrom: Math.max(...s.map((a) => a.distance)),
  };
}

/** Where a ray has got to after this long, or null before it sets off or after it arrives. */
export function alongRay(ray: EarthRay, seconds: number): { angle: number; radius: number } | null {
  const n = ray.time.length;
  if (seconds <= 0 || seconds >= ray.time[n - 1]) return null;
  let i = 1;
  while (ray.time[i] < seconds) i++;
  const s = (seconds - ray.time[i - 1]) / (ray.time[i] - ray.time[i - 1] || 1);
  return { angle: ray.angle[i - 1] + s * (ray.angle[i] - ray.angle[i - 1]), radius: ray.radius[i - 1] + s * (ray.radius[i] - ray.radius[i - 1]) };
}

/** What a seismometer this far round would draw: a little noise, then each wave as it comes. */
export function seismogram(degrees: number, seconds: number, samples: number, only: 'both' | WaveKind = 'both'): Float64Array {
  const p = only === 'S' ? null : firstArrival('P', degrees);
  const s = only === 'P' ? null : firstArrival('S', degrees);
  return Float64Array.from({ length: samples }, (_, i) => {
    const t = (i / (samples - 1)) * seconds;
    const noise = 0.012 * (Math.sin(t * 0.31) + Math.sin(t * 0.173 + 1) + Math.sin(t * 0.077 + 2));
    const burst = (at: number | null, size: number, period: number, dies: number) =>
      at === null || t < at ? 0 : size * Math.exp(-(t - at) / dies) * Math.sin((2 * Math.PI * (t - at)) / period);
    return noise + burst(p, 0.42, 11, 55) + burst(s, 1, 19, 95);
  });
}
