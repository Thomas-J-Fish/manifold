/* Alpha, beta and gamma radiation on its way from a source to a detector.
 *
 * What stops radiation is how much matter is in the way, so thicknesses are
 * turned into grams behind each square centimetre and the same rule does for air,
 * paper, aluminium and lead.
 */

import { erfc } from '../math/specfun';
import type { Rng } from '../math/random';

export type RayKind = 'alpha' | 'beta' | 'gamma';
export type Absorber = 'none' | 'paper' | 'aluminium' | 'lead';

export interface Source {
  kind: RayKind;
  name: string;
  isotope: string;
  /** MeV: of each alpha or gamma, and of the fastest betas. */
  energy: number;
  /** Decays a second. */
  activity: number;
  /** Share of those reaching the tube that it notices. */
  noticed: number;
  /** Pairs of ions made in each millimetre of air. */
  ionises: number;
  colour: string;
}

export const SOURCES: Source[] = [
  { kind: 'alpha', name: 'Alpha', isotope: 'americium-241', energy: 5.5, activity: 37_000, noticed: 1, ionises: 4000, colour: '#f87171' },
  { kind: 'beta', name: 'Beta', isotope: 'strontium-90', energy: 2.28, activity: 37_000, noticed: 1, ionises: 7, colour: '#38bdf8' },
  { kind: 'gamma', name: 'Gamma', isotope: 'cobalt-60', energy: 1.25, activity: 3_700_000, noticed: 0.01, ionises: 0.05, colour: '#a3e635' },
];
export const SOURCE_BY_KIND = new Map(SOURCES.map((s) => [s.kind, s]));

/** g/cm³, and cm²/g for the gamma rays of cobalt-60. */
export const ABSORBERS: { id: Absorber; name: string; density: number; gamma: number; colour: string }[] = [
  { id: 'none', name: 'Nothing', density: 0, gamma: 0, colour: '#000000' },
  { id: 'paper', name: 'Paper', density: 0.8, gamma: 0.061, colour: '#f8fafc' },
  { id: 'aluminium', name: 'Aluminium', density: 2.7, gamma: 0.05496, colour: '#cbd5e1' },
  { id: 'lead', name: 'Lead', density: 11.34, gamma: 0.05876, colour: '#64748b' },
];
export const ABSORBER_BY_ID = new Map(ABSORBERS.map((a) => [a.id, a]));

const AIR = { density: 0.0012, gamma: 0.0569 };
/** g/cm²: an alpha goes this far, give or take four parts in a hundred. */
const ALPHA_RANGE = 0.0048;
const ALPHA_SPREAD = 0.04;
/** g/cm²: the fastest betas stop here, and cm²/g for the thinning out before that. */
const BETA_RANGE = 1.134;
const BETA_THINS = 17 / 2.28 ** 1.14;

/** Background: counts a second with no source at all. */
export const BACKGROUND = 0.4;
/** Radius of the window of the tube, in centimetres. */
export const WINDOW = 1;

/** Share of radiation still going after so much matter, in g/cm² or, for gammas, in lengths of absorption. */
export function survives(kind: RayKind, matter: number): number {
  if (matter <= 0) return 1;
  if (kind === 'alpha') return 0.5 * erfc((matter - ALPHA_RANGE) / (Math.SQRT2 * ALPHA_SPREAD * ALPHA_RANGE));
  if (kind === 'beta') return matter >= BETA_RANGE ? 0 : Math.exp(-BETA_THINS * matter) * (1 - (matter / BETA_RANGE) ** 4);
  return Math.exp(-matter);
}

export interface Bench {
  kind: RayKind;
  absorber: Absorber;
  /** Millimetres of absorber. */
  thickness: number;
  /** Centimetres from the source to the tube. */
  distance: number;
}

/** Where the absorber stands: just in front of the source. */
export const absorberAt = (b: Bench): number => Math.min(1.2, b.distance * 0.4);

/** Matter met by the time something has gone `x` centimetres from the source. */
export function matterTo(b: Bench, x: number): number {
  const a = ABSORBER_BY_ID.get(b.absorber)!;
  const thick = b.thickness / 10;
  const from = absorberAt(b);
  const inside = a.density ? Math.max(0, Math.min(thick, x - from)) : 0;
  const air = Math.max(0, x - inside);
  return b.kind === 'gamma' ? air * AIR.density * AIR.gamma + inside * a.density * a.gamma : air * AIR.density + inside * a.density;
}

export const transmission = (b: Bench): number => survives(b.kind, matterTo(b, Math.max(b.distance, absorberAt(b) + (b.absorber === 'none' ? 0 : b.thickness / 10))));

/** Counts a second from the source itself: what is sent this way, gets through and is noticed. */
export function countRate(b: Bench): number {
  const s = SOURCE_BY_KIND.get(b.kind)!;
  const facing = (1 - b.distance / Math.hypot(b.distance, WINDOW)) / 2;
  return s.activity * s.noticed * facing * transmission(b);
}

/** How far this one gets, in centimetres; Infinity if it reaches the tube. */
export function stopsAt(b: Bench, u: number): number {
  if (u < transmission(b)) return Infinity;
  let low = 0;
  let high = b.distance;
  for (let i = 0; i < 40; i++) {
    const mid = (low + high) / 2;
    if (survives(b.kind, matterTo(b, mid)) > u) low = mid;
    else high = mid;
  }
  return high;
}

/** Running total of counts, every tenth of a second. Each is random; the rate is not. */
export function counts(rate: number, seconds: number, random: Rng): Float64Array {
  const out = new Float64Array(Math.ceil(seconds * 10) + 1);
  const mean = rate / 10;
  for (let i = 1; i < out.length; i++) out[i] = out[i - 1] + random.poisson(mean);
  return out;
}
