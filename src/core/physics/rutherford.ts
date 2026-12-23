/* Alpha particles meeting a nucleus.
 *
 * Lengths are in femtometres, a millionth of a millionth of a millimetre and a
 * bit, and energies in MeV. An alpha is pushed by the inverse-square force and
 * nothing else, and the nucleus is taken not to move.
 */

/** e²/4πε₀, in MeV fm. */
const COULOMB = 1.44;
/** Atoms in each cubic metre of gold. */
const GOLD = 5.9e28;

/** How close an alpha aimed straight at a nucleus gets before it is turned back. */
export const closest = (energy: number, charge: number): number => (COULOMB * 2 * charge) / energy;

/** Degrees an alpha is turned through, for a miss distance and the head-on distance. */
export const deflection = (miss: number, headOn: number): number => (2 * Math.atan2(headOn, 2 * Math.abs(miss)) * 180) / Math.PI;

export interface Path {
  x: Float64Array;
  y: Float64Array;
  /** In femtometres of unslowed travel. */
  t: Float64Array;
  /** Degrees between coming in and going out. */
  turned: number;
}

/**
 * Follows an alpha from `reach` away on the left until it is `reach` away again.
 * With no nucleus there is nothing small enough to turn it: spread through a
 * whole atom, the same charge pushes a hundred thousand times less.
 */
export function pathPast(miss: number, headOn: number, reach: number, spread = false): Path {
  const xs: number[] = [-reach];
  const ys: number[] = [miss];
  const ts: number[] = [0];
  let [x, y, vx, vy, t] = [-reach, miss, 1, 0, 0];
  // Already slowed a little by the time it is this close.
  if (!spread) vx = Math.sqrt(Math.max(0, 1 - headOn / Math.hypot(x, y)));
  const push = (px: number, py: number): [number, number] => {
    if (spread) return [0, 0];
    const r = Math.hypot(px, py);
    const f = headOn / (2 * r * r * r);
    return [f * px, f * py];
  };
  let [ax, ay] = push(x, y);
  for (let i = 0; i < 20000; i++) {
    // Shorter steps where it matters, closer in.
    const h = Math.min(reach / 60, 0.01 * Math.hypot(x, y));
    vx += (ax * h) / 2;
    vy += (ay * h) / 2;
    x += vx * h;
    y += vy * h;
    [ax, ay] = push(x, y);
    vx += (ax * h) / 2;
    vy += (ay * h) / 2;
    t += h;
    if (i % 3 === 0) {
      xs.push(x);
      ys.push(y);
      ts.push(t);
    }
    if (t > reach / 4 && Math.hypot(x, y) > 1.6 * reach) break;
  }
  return { x: Float64Array.from(xs), y: Float64Array.from(ys), t: Float64Array.from(ts), turned: Math.abs((Math.atan2(vy, vx) * 180) / Math.PI) };
}

/** Share of alphas turned through more than an angle by a foil so many micrometres thick. */
export function beyond(degrees: number, energy: number, charge: number, micrometres: number): number {
  const half = closest(energy, charge) / 2;
  const cot = 1 / Math.tan((degrees * Math.PI) / 360);
  // Femtometres squared into square metres.
  return Math.min(1, GOLD * micrometres * 1e-6 * Math.PI * half * half * 1e-30 * cot * cot);
}

/** The angle one alpha comes out at: many tiny nudges, and once in a while one great one. */
export function foilAngle(energy: number, charge: number, micrometres: number, nuclear: boolean, random: () => number): number {
  const u = random();
  const small = () => {
    const r = Math.sqrt(-2 * Math.log(1 - random()));
    return Math.min(3, r);
  };
  if (!nuclear) return small();
  const often = beyond(3, energy, charge, micrometres);
  if (u >= often) return small();
  // The same rule turned round: which angle is passed this rarely?
  const cot = Math.sqrt(u / beyond(90, energy, charge, micrometres));
  return (2 * Math.atan(1 / cot) * 180) / Math.PI;
}
