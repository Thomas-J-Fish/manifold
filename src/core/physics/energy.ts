/* Which stores a run uses, and one scale to draw them all on. */

import { storesAt, type MechTrajectory, type Stores } from './mechanics';

export type StoreName = 'kinetic' | 'gravitational' | 'elastic' | 'thermal' | 'chemical';

/** Reading order: where energy comes from, where it goes, where it ends up. */
const ORDER: StoreName[] = ['chemical', 'kinetic', 'gravitational', 'elastic', 'thermal'];

export interface EnergyRange {
  shown: StoreName[];
  /** Work is being done from outside, and not out of a chemical store. */
  pushed: boolean;
  largest: number;
  lowest: number;
}

/** Looks through the whole run, so that the list of stores and the scale are
 * settled before the clock starts and never change while it is moving. */
export function energyRange(traj: MechTrajectory): EnergyRange {
  const { world } = traj.prep;
  const most: Record<StoreName, number> = { kinetic: 0, gravitational: 0, elastic: 0, thermal: 0, chemical: 0 };
  let largest = 0;
  let lowest = 0;
  const stride = Math.max(1, Math.floor(traj.count / 1500));
  const look = (s: Stores) => {
    // The end-to-end bar has to fit as well: everything above zero in one
    // direction from it, everything below in the other.
    let above = 0;
    let below = 0;
    for (const name of ORDER) {
      const v = s[name] ?? 0;
      most[name] = Math.max(most[name], Math.abs(v));
      if (v >= 0) above += v;
      else below += v;
    }
    largest = Math.max(largest, above);
    lowest = Math.min(lowest, below);
  };
  for (let k = 0; k < traj.count; k += stride) look(storesAt(traj, k));
  if (traj.count) look(storesAt(traj, traj.count - 1));

  const span = largest - lowest;
  const has: Record<StoreName, boolean> = {
    chemical: (world.chemical ?? 0) > 0,
    kinetic: true,
    gravitational: world.gravity > 0 && most.gravitational > 1e-6 * span,
    elastic: world.links.some((l) => l.kind === 'spring'),
    // A run that only ever loses a sliver, to a trace of damping, is a run
    // about something else.
    thermal: most.thermal > 5e-3 * span,
  };
  return { shown: ORDER.filter((name) => has[name]), pushed: traj.prep.pushes.length > 0 && !has.chemical, largest, lowest };
}

/** Ends of the scale: the range itself with a little room. */
export function energyScale(largest: number, lowest: number): { top: number; bottom: number } {
  const span = largest - lowest;
  if (!(span > 0)) return { top: 1, bottom: 0 };
  // A hair below zero is the last digit of something that should be nothing.
  return { top: largest + 0.02 * span, bottom: lowest < -1e-3 * span ? lowest - 0.02 * span : 0 };
}

/** An amount of energy to the places the scale deserves, so that the last digit
 * is steady while the rest of it changes. */
export function joules(v: number, span: number): string {
  const [unit, by] = span >= 2e6 ? ['MJ', 1e6] : span >= 2e3 ? ['kJ', 1e3] : ['J', 1];
  const size = span / (by as number);
  const places = size >= 100 ? 0 : size >= 10 ? 1 : size >= 1 ? 2 : 3;
  const text = (v / (by as number)).toFixed(places);
  // "−0.0" is a rounding error with a minus sign on it.
  return `${(Number(text) === 0 ? (0).toFixed(places) : text).replace('-', '−')} ${unit}`;
}
