/* A box of particles followed through time, with every moment kept, so that the
 * clock can be dragged back and so that a heater can be turned in the middle of a
 * run without the past changing. */

import { advanceBox, createBox, kinetic, refresh, settle, touching, type Box, type BoxSpec } from './particles';
import { bondsEach, type Heating, sampleAt } from './heating';

/** Steps from one kept moment to the next, and how much time that is. */
const STEPS = 10;
export const FRAME = 0.1;

export interface BoxFrame {
  x: Float64Array;
  y: Float64Array;
  vx: Float64Array;
  vy: Float64Array;
  lid: number;
  lidSpeed: number;
  /** In bonds, for all the particles together. */
  kinetic: number;
  potential: number;
  supplied: number;
  owed: number;
  touching: number;
}

export interface BoxRun {
  box: Box;
  frames: BoxFrame[];
  /** Energy of the same particles packed together and perfectly still. */
  still: number;
}

function keep(box: Box): BoxFrame {
  return {
    x: box.x.slice(),
    y: box.y.slice(),
    vx: box.vx.slice(),
    vy: box.vy.slice(),
    lid: box.lid,
    lidSpeed: box.lidSpeed,
    kinetic: kinetic(box),
    potential: box.potential,
    supplied: box.supplied,
    owed: box.owed,
    touching: touching(box),
  };
}

/**
 * Packs the particles cold, then warms each of them by so many bonds before the
 * clock starts. `each` of 0.2 or so is a cold solid, and 5 a gas.
 */
export function startRun(spec: BoxSpec, each: number): BoxRun {
  const box = createBox({ ...spec, start: 0.02 });
  settle(box, 0.02, 12);
  const n = spec.count;
  // Two hundredths of a bond moving, and as much again in the stretch.
  const still = box.potential - kinetic(box);
  const wanted = n * each - 2 * kinetic(box);
  if (wanted > 0) {
    const power = 6 * Math.max(1, n / 80);
    advanceBox(box, Math.round(wanted / power / 0.01), power);
    advanceBox(box, 1200, 0);
  }
  box.time = 0;
  box.supplied = 0;
  box.owed = 0;
  return { box, frames: [keep(box)], still };
}

/** Same particles, at a temperature, left alone. */
export function steadyRun(spec: BoxSpec, temperature: number): BoxRun {
  const box = createBox({ ...spec, start: temperature });
  const still = box.potential;
  settle(box, temperature, 60);
  return { box, frames: [keep(box)], still };
}

/** Runs on until there are this many moments, or time is up. True once there are. */
export function extendRun(run: BoxRun, count: number, power: (frame: number) => number, milliseconds = Infinity): boolean {
  const began = performance.now();
  while (run.frames.length < count) {
    advanceBox(run.box, STEPS, power(run.frames.length - 1));
    run.frames.push(keep(run.box));
    if (performance.now() - began > milliseconds) break;
  }
  return run.frames.length >= count;
}

/** Forgets everything after this moment and stands ready to go on from it. */
export function rewindRun(run: BoxRun, frame: number): void {
  const at = Math.max(0, Math.min(run.frames.length - 1, frame));
  if (at === run.frames.length - 1) return;
  run.frames.length = at + 1;
  const f = run.frames[at];
  const { box } = run;
  box.x.set(f.x);
  box.y.set(f.y);
  box.vx.set(f.vx);
  box.vy.set(f.vy);
  Object.assign(box, { lid: f.lid, lidSpeed: f.lidSpeed, potential: f.potential, supplied: f.supplied, owed: f.owed, time: at * FRAME });
  // The forces are worked out again from where everything is.
  refresh(box);
}

/** Moments in a run that goes with the heating of a real substance. */
export const MATCHED = 1200;

/** Heat for the particles from one moment to the next, to keep in step with the real thing. */
export function matchedPower(heated: Heating, count: number): (frame: number) => number {
  const { duration } = heated.setup;
  const at = (frame: number) => {
    const t = (Math.min(MATCHED, frame) / MATCHED) * duration;
    const [temperature, melted, boiled] = [heated.temperature, heated.melted, heated.boiled].map((ys) => sampleAt(ys, t, duration));
    return bondsEach(heated.substance, { temperature, melted, boiled });
  };
  return (frame) => (count * (at(frame + 1) - at(frame))) / FRAME;
}
