/* The forces on the bench, one at a time.
 *
 * The solver works with sums: it needs the total on each mass and nothing else.
 * A free-body diagram needs the opposite, every force by itself, with what is
 * pushing, what is being pushed and where. This module takes a stored sample
 * apart into that list.
 *
 * It is a separate reading of the same run rather than a second copy of the
 * numbers inside the solver, which is worth something: adding the list back up
 * has to give mass × acceleration, and the tests hold it to that.
 *
 * Every force here also has its partner. The two halves of an interaction are
 * the same size, opposite, and act on different objects, and `on` and `by`
 * swap over between them. The partner of a weight is the pull on the Earth,
 * which is not on the bench, so that one is left out.
 */

import { chemicalSpent, dragAt, pushAt, type MechTrajectory } from './mechanics';

export type ForceKind =
  | 'weight'
  | 'drag'
  | 'push'
  | 'tension'
  | 'thrust'
  | 'spring'
  | 'normal'
  | 'friction'
  | 'contact';

export interface BenchForce {
  kind: ForceKind;
  /** What to call it, when the scene has a name of its own for it. */
  name?: string;
  /** Newtons. */
  fx: number;
  fy: number;
  size: number;
  /** Ids of the object it acts on and the object it comes from. Air, the Earth
   * and whoever is pushing are not on the bench, so `by` is empty for those. */
  on: string;
  by: string;
  /** Where it acts, in metres: the middle of a mass, or a point of contact. */
  x: number;
  y: number;
  /** The half of the pair that acts on a surface, a fixed point or a peg. */
  onFixed: boolean;
}

/** What each one is called on a diagram. */
export const FORCE_NAMES: Record<ForceKind, string> = {
  weight: 'Weight',
  drag: 'Drag',
  push: 'Push',
  tension: 'Tension',
  thrust: 'Thrust',
  spring: 'Spring force',
  normal: 'Normal contact force',
  friction: 'Friction',
  contact: 'Contact force',
};

/**
 * One colour for each kind of force, and the same colour for the store it
 * fills or empties. Weight moves energy in and out of the gravitational store,
 * a spring the elastic one, friction and drag the thermal one, and a push draws
 * on the chemical one, so an amber arrow and an amber bar are two views of one
 * thing. Forces that only hold something in place have colours of their own.
 */
export const FORCE_COLOURS: Record<ForceKind, string> = {
  weight: '#fbbf24',
  drag: '#fb8a6b',
  push: '#c084fc',
  tension: '#a3e635',
  thrust: '#a3e635',
  spring: '#2dd4bf',
  normal: '#f472b6',
  friction: '#f4643c',
  contact: '#f472b6',
};

export const STORE_COLOURS = {
  kinetic: '#38bdf8',
  gravitational: FORCE_COLOURS.weight,
  elastic: FORCE_COLOURS.spring,
  thermal: FORCE_COLOURS.friction,
  chemical: FORCE_COLOURS.push,
} as const;

/** Below this a force is the solver's rounding, not something to draw. */
const NEGLIGIBLE = 1e-7;

/** Every force acting at sample k, on masses first and then on fixed things. */
export function forcesAt(traj: MechTrajectory, k: number): BenchForce[] {
  const { prep } = traj;
  const { world } = prep;
  const n = prep.free.length;
  const nl = world.links.length;
  const np = world.pulleys.length;
  const out: BenchForce[] = [];
  const fixed: BenchForce[] = [];
  if (k < 0 || k >= traj.count) return out;

  const px = (i: number) => traj.pos[k * 2 * n + 2 * i];
  const py = (i: number) => traj.pos[k * 2 * n + 2 * i + 1];
  const add = (kind: ForceKind, i: number, by: string, fx: number, fy: number, name?: string) => {
    const size = Math.hypot(fx, fy);
    if (size < NEGLIGIBLE) return;
    out.push({ kind, name, fx, fy, size, on: prep.free[i].id, by, x: px(i), y: py(i), onFixed: false });
  };
  const addFixed = (kind: ForceKind, on: string, by: string, fx: number, fy: number, x: number, y: number) => {
    const size = Math.hypot(fx, fy);
    if (size < NEGLIGIBLE) return;
    fixed.push({ kind, fx, fy, size, on, by, x, y, onFixed: true });
  };

  for (let i = 0; i < n; i++) add('weight', i, '', 0, -prep.mass[i] * world.gravity);

  const t = traj.time[k];
  if (!chemicalSpent(world, traj.supplied[k])) {
    for (const p of prep.pushes) {
      const size = pushAt(p, t);
      add('push', p.i, '', size * p.ux, size * p.uy, p.label || undefined);
    }
  }

  if (world.dragMode !== 'none') {
    const b = dragAt(world, t);
    for (let i = 0; i < n; i++) {
      const vx = traj.vel[k * 2 * n + 2 * i];
      const vy = traj.vel[k * 2 * n + 2 * i + 1];
      const each = world.dragMode === 'linear' ? b : b * Math.hypot(vx, vy);
      add('drag', i, '', -each * vx, -each * vy);
    }
  }

  for (const l of prep.links) {
    const f = traj.linkForce[k * nl + l.index];
    if (!Number.isFinite(f) || Math.abs(f) < NEGLIGIBLE) continue;
    const link = world.links[l.index];
    const ax = l.ai >= 0 ? px(l.ai) : l.ax;
    const ay = l.ai >= 0 ? py(l.ai) : l.ay;
    const bx = l.bi >= 0 ? px(l.bi) : l.bx;
    const by = l.bi >= 0 ? py(l.bi) : l.by;
    const len = Math.hypot(bx - ax, by - ay) || 1;
    // Positive is a pull, so the force on each end points toward the other.
    const fx = (f * (bx - ax)) / len;
    const fy = (f * (by - ay)) / len;
    const kind: ForceKind = l.kind === 'spring' ? 'spring' : f > 0 ? 'tension' : 'thrust';
    if (l.ai >= 0) add(kind, l.ai, link.b, fx, fy);
    else addFixed(kind, link.a, link.b, fx, fy, ax, ay);
    if (l.bi >= 0) add(kind, l.bi, link.a, -fx, -fy);
    else addFixed(kind, link.b, link.a, -fx, -fy, bx, by);
  }

  for (const p of prep.pulleys) {
    const f = traj.pulleyForce[k * np + p.index];
    if (!Number.isFinite(f) || Math.abs(f) < NEGLIGIBLE) continue;
    const pulley = world.pulleys[p.index];
    let onPegX = 0;
    let onPegY = 0;
    for (const [i, x, y, id] of [
      [p.ai, p.ax, p.ay, pulley.a],
      [p.bi, p.bx, p.by, pulley.b],
    ] as const) {
      const ex = i >= 0 ? px(i) : x;
      const ey = i >= 0 ? py(i) : y;
      const run = Math.hypot(p.px - ex, p.py - ey) || 1;
      const fx = (f * (p.px - ex)) / run;
      const fy = (f * (p.py - ey)) / run;
      if (i >= 0) add('tension', i, pulley.id, fx, fy);
      else addFixed('tension', id, pulley.id, fx, fy, ex, ey);
      onPegX -= fx;
      onPegY -= fy;
    }
    addFixed('tension', pulley.id, pulley.a, onPegX, onPegY, p.px, p.py);
  }

  for (let i = 0; i < n; i++) {
    const si = traj.contactSurface[k * n + i];
    const s = si >= 0 ? prep.surfaces.find((x) => x.index === si) : undefined;
    if (!s) continue;
    const id = world.surfaces[si].id;
    const normal = traj.normalForce[k * n + i];
    const friction = traj.frictionForce[k * n + i];
    const cx = px(i) - prep.radius[i] * s.nx;
    const cy = py(i) - prep.radius[i] * s.ny;
    add('normal', i, id, normal * s.nx, normal * s.ny);
    add('friction', i, id, friction * s.ux, friction * s.uy);
    addFixed('normal', id, prep.free[i].id, -normal * s.nx, -normal * s.ny, cx, cy);
    addFixed('friction', id, prep.free[i].id, -friction * s.ux, -friction * s.uy, cx, cy);
  }

  for (let c = traj.touchFrom[k]; c < traj.touchFrom[k + 1]; c++) {
    const touch = traj.touches[c];
    const fx = touch.force * touch.nx;
    const fy = touch.force * touch.ny;
    add('contact', touch.j, prep.free[touch.i].id, fx, fy);
    add('contact', touch.i, prep.free[touch.j].id, -fx, -fy);
  }

  return [...out, ...fixed];
}

/** The single force that would do the same as all the ones on this mass. */
export function resultantOn(forces: BenchForce[], body: string): { fx: number; fy: number; size: number } {
  let fx = 0;
  let fy = 0;
  let largest = 0;
  for (const f of forces) {
    if (f.on !== body || f.onFixed) continue;
    fx += f.fx;
    fy += f.fy;
    largest = Math.max(largest, f.size);
  }
  // Forces that balance leave a last few digits behind. Calling that zero is
  // the honest reading: a book on a table has no resultant force on it.
  const size = Math.hypot(fx, fy);
  if (size < 1e-6 * largest) return { fx: 0, fy: 0, size: 0 };
  return { fx, fy, size };
}

/**
 * The largest force on any mass at any time in the run so far, for choosing one
 * scale that every arrow can keep for the whole of it. Sampled rather than
 * exhaustive: it is a scale, and it is rounded up to a tidy number anyway.
 */
export function largestForce(traj: MechTrajectory): number {
  let most = 0;
  const stride = Math.max(1, Math.floor(traj.count / 400));
  for (let k = 0; k < traj.count; k += stride) {
    for (const f of forcesAt(traj, k)) if (!f.onFixed && f.size > most) most = f.size;
  }
  return most;
}
