/* A chain reaction, neutron by neutron.
 *
 * Neutrons fly in straight lines and split what they run into. Each split sends
 * out two or three more, 2.43 on average for uranium-235. Whether that grows,
 * holds steady or dies out is a matter of how many are lost: out of the sides, or
 * into the control rods. Nothing here is told which it will be.
 */

import { Rng } from '../math/random';

export type Pile = 'nuclei' | 'reactor';

export interface ChainSpec {
  pile: Pile;
  /** Nuclei only: how many across. More of them, and fewer neutrons get away. */
  across: number;
  /** Which of all the ways it could have gone. */
  sample: number;
}

export interface Split {
  /** When, where, and which way the two halves went. */
  t: number;
  x: number;
  y: number;
  way: number;
}

export interface ChainFrame {
  /** x, y, and velocity, four for each neutron. */
  neutrons: Float64Array;
  /** How many of the splits have happened. */
  splits: number;
  /** Which nuclei are still whole. */
  whole: Uint8Array;
  escaped: number;
  absorbed: number;
  state: number[];
}

export interface ChainRun {
  spec: ChainSpec;
  width: number;
  height: number;
  /** Nuclei, or fuel rods: x and y in turn. */
  fuel: Float64Array;
  radius: number;
  /** Control rods, where they stand. */
  rods: number[];
  frames: ChainFrame[];
  splits: Split[];
  random: Rng;
}

/** Seconds from one kept moment to the next. */
export const TICK = 1 / 30;
const SPEED = 6;
export const NEUTRONS_EACH = 2.43;
/** Joules from each split: 200 MeV. */
export const PER_SPLIT = 3.2e-11;
/** More than this and the picture is only a blur. The reaction is far past stopping by then. */
export const MOST = 700;

/** In a reactor: how far a neutron goes between bumping into the water, and what a
 * fuel rod does with one that crosses it. */
const WATER = 1.6;
const BURNS = 0.62;
const SWALLOWS = 0.16;

export function startChain(spec: ChainSpec): ChainRun {
  const random = new Rng(spec.sample * 7919 + 11);
  const reactor = spec.pile === 'reactor';
  const fuel: number[] = [];
  let width = 24;
  let height = 15;
  if (reactor) {
    for (let i = 0; i < 6; i++) for (let j = 0; j < 7; j++) fuel.push(2 + i * 4, 1.5 + j * 2);
  } else {
    const across = Math.max(3, Math.round(spec.across));
    const apart = 1.55;
    const rows = Math.max(3, Math.round(across * 0.72));
    for (let j = 0; j < rows; j++) for (let i = 0; i < across - (j % 2); i++) fuel.push((i + 0.5 * (j % 2)) * apart, j * apart * 0.866);
    width = (across - 1) * apart;
    height = (rows - 1) * apart * 0.866;
  }
  const run: ChainRun = {
    spec,
    width,
    height,
    fuel: Float64Array.from(fuel),
    radius: reactor ? 0.55 : 0.5,
    rods: reactor ? [4, 8, 12, 16, 20] : [],
    frames: [],
    splits: [],
    random,
  };
  const neutrons: number[] = [];
  if (reactor) {
    for (let k = 0; k < 40; k++) {
      const way = random.uniform(0, 2 * Math.PI);
      neutrons.push(random.uniform(4, 20), random.uniform(3, 12), SPEED * Math.cos(way), SPEED * Math.sin(way));
    }
  } else {
    // One slow neutron, aimed at the nucleus in the middle of the nearest side.
    const row = Math.floor(Math.round(spec.across * 0.72) / 2);
    neutrons.push(-5, row * 1.55 * 0.866, SPEED * 0.75, 0);
  }
  run.frames.push({ neutrons: Float64Array.from(neutrons), splits: 0, whole: new Uint8Array(run.fuel.length / 2).fill(1), escaped: 0, absorbed: 0, state: random.save() });
  return run;
}

/** Runs on until there are so many moments. `rods` is how far in they are, from 0 to 1. */
export function extendChain(run: ChainRun, count: number, rods: number): void {
  const { fuel, radius, width, height, random } = run;
  const reactor = run.spec.pile === 'reactor';
  const margin = reactor ? 0.2 : 6;
  while (run.frames.length < count) {
    const last = run.frames[run.frames.length - 1];
    const t = run.frames.length * TICK;
    const whole = reactor ? last.whole : last.whole.slice();
    const next: number[] = [];
    const born: number[] = [];
    let { escaped, absorbed } = last;
    for (let k = 0; k < last.neutrons.length; k += 4) {
      let [x, y, vx, vy] = [last.neutrons[k], last.neutrons[k + 1], last.neutrons[k + 2], last.neutrons[k + 3]];
      const before = inFuel(fuel, radius, x, y, whole);
      x += vx * TICK;
      y += vy * TICK;
      if (x < -margin || x > width + margin || y < -margin || y > height + margin) {
        escaped++;
        continue;
      }
      // Into a control rod: they hang from the top.
      if (reactor && y > height * (1 - rods) && run.rods.some((r) => Math.abs(x - r) < 0.3)) {
        absorbed++;
        continue;
      }
      const hit = inFuel(fuel, radius, x, y, whole);
      if (hit >= 0 && hit !== before) {
        const u = random.next();
        if (!reactor || u < BURNS) {
          if (!reactor) whole[hit] = 0;
          const way = random.uniform(0, 2 * Math.PI);
          run.splits.push({ t, x: reactor ? x : fuel[2 * hit], y: reactor ? y : fuel[2 * hit + 1], way });
          const out = random.next() < NEUTRONS_EACH - 2 ? 3 : 2;
          for (let i = 0; i < out; i++) {
            const a = random.uniform(0, 2 * Math.PI);
            // From the edge, so that they do not start by hitting what they came from.
            born.push(fuel[2 * hit] + radius * 1.05 * Math.cos(a), fuel[2 * hit + 1] + radius * 1.05 * Math.sin(a), SPEED * Math.cos(a), SPEED * Math.sin(a));
          }
          continue;
        }
        if (u < BURNS + SWALLOWS) {
          absorbed++;
          continue;
        }
      }
      // Bumping about in the water between the fuel rods.
      if (reactor && random.next() < (SPEED * TICK) / WATER) {
        const a = random.uniform(0, 2 * Math.PI);
        vx = SPEED * Math.cos(a);
        vy = SPEED * Math.sin(a);
      }
      next.push(x, y, vx, vy);
    }
    next.push(...born);
    run.frames.push({ neutrons: Float64Array.from(next.slice(0, MOST * 4)), splits: run.splits.length, whole, escaped, absorbed, state: random.save() });
  }
}

/** Which piece of fuel a neutron is in, or -1. */
function inFuel(fuel: Float64Array, radius: number, x: number, y: number, whole: Uint8Array): number {
  for (let i = 0; i < whole.length; i++) {
    if (!whole[i]) continue;
    const dx = x - fuel[2 * i];
    if (dx > radius || dx < -radius) continue;
    const dy = y - fuel[2 * i + 1];
    if (dx * dx + dy * dy < radius * radius) return i;
  }
  return -1;
}

/** Forgets what comes after this moment and stands ready to go on differently. */
export function rewindChain(run: ChainRun, frame: number): void {
  const at = Math.max(0, Math.min(run.frames.length - 1, frame));
  if (at === run.frames.length - 1) return;
  run.frames.length = at + 1;
  run.splits.length = run.frames[at].splits;
  run.random.restore(run.frames[at].state);
}
