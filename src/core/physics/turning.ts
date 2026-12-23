/* Things that turn: a beam on a pivot, levers, and gears.
 *
 * Forces in newtons, distances in centimetres as a metre rule has them, and
 * moments in newton centimetres until they are written down.
 */

export interface Hung {
  force: number;
  /** Centimetres from the pivot; left is negative. */
  at: number;
}

export interface Beam {
  loads: Hung[];
  /** Newtons, acting at the middle, which is `middle` from the pivot. */
  weight: number;
  middle: number;
  /** Half its length, cm. */
  half: number;
}

export const G = 9.8;

/** Clockwise and anticlockwise totals, N cm. */
export function moments(b: Beam): { clockwise: number; anticlockwise: number } {
  const all = [...b.loads, { force: b.weight, at: b.middle }];
  let clockwise = 0;
  let anticlockwise = 0;
  for (const h of all) {
    if (h.at > 0) clockwise += h.force * h.at;
    else anticlockwise -= h.force * h.at;
  }
  return { clockwise, anticlockwise };
}

/** How far it can tip before an end is on the bench, in radians. */
export const MOST_TIP = 0.24;

/**
 * Lets go of a level beam and follows it: degrees clockwise at each hundredth of
 * a second. Turning force over how hard it is to turn, with a little rubbing.
 */
export function swing(b: Beam, seconds: number): Float64Array {
  const steps = Math.round(seconds * 100);
  const out = new Float64Array(steps + 1);
  const { clockwise, anticlockwise } = moments(b);
  const net = clockwise - anticlockwise;
  // kg cm²: each load as a point, and the beam as a rod about the pivot.
  const inertia = b.loads.reduce((sum, h) => sum + (h.force / G) * h.at * h.at, 0) + (Math.max(0.3, b.weight) / G) * ((b.half * b.half) / 3 + b.middle * b.middle);
  let angle = 0;
  let rate = 0;
  const dt = 0.01;
  // A hundredth part out of balance is not enough to beat the friction at the pivot.
  const stuck = Math.abs(net) < 0.004 * Math.max(1, clockwise + anticlockwise);
  for (let i = 0; i <= steps; i++) {
    out[i] = (angle * 180) / Math.PI;
    if (stuck) continue;
    // 1 N cm is 100 kg cm²/s².
    rate += ((100 * net * Math.cos(angle)) / inertia - 0.8 * rate) * dt;
    angle += rate * dt;
    if (Math.abs(angle) >= MOST_TIP) {
      angle = Math.sign(angle) * MOST_TIP;
      rate = 0;
    }
  }
  return out;
}

/** What has to be put on at a distance to balance the rest, in newtons. Null if nothing there could. */
export function toBalance(b: Beam, at: number): number | null {
  const { clockwise, anticlockwise } = moments(b);
  const needed = (anticlockwise - clockwise) / at;
  return Number.isFinite(needed) && needed > 0 ? needed : null;
}

// ------------------------------------------------------------------ levers

export type LeverKind = 'crowbar' | 'barrow' | 'rod';

/** Effort that just holds a load, from the two distances to the pivot. */
export const effortFor = (load: number, loadAt: number, effortAt: number): number => (load * loadAt) / effortAt;

// ------------------------------------------------------------------ gears

export interface GearTrain {
  /** Teeth, in the order they mesh. */
  teeth: number[];
  /** Turns a second of the first, and the moment on it, N m. */
  speed: number;
  moment: number;
}

/** Each gear's speed (negative when it goes the other way) and the moment it can give. */
export function gears(train: GearTrain): { speed: number; moment: number }[] {
  return train.teeth.map((n, i) => ({ speed: (train.speed * train.teeth[0] * (i % 2 ? -1 : 1)) / n, moment: (train.moment * n) / train.teeth[0] }));
}

/** Teeth all have the same width, so the size of a gear goes up with how many it has. */
export const gearRadius = (teeth: number): number => teeth * 0.085;
