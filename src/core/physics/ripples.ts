/* Water waves in a shallow tank, seen from above, and waves made of particles.
 *
 * The tank is the wave equation on a grid. What it needs to know is how fast a
 * ripple goes at each place, and that comes from the depth of the water, the
 * frequency and the surface tension, so that one laid over a sheet of glass
 * really is slower and shorter.
 */

const G = 9.81;
/** Surface tension over density for water at room temperature, m³/s². */
const TENSION = 0.0728 / 998;

/** Waves per metre, as an angle, for ripples of a frequency on water this deep. */
export function waveNumber(frequency: number, depth: number): number {
  const w2 = (2 * Math.PI * frequency) ** 2;
  const rate = (k: number) => (G * k + TENSION * k ** 3) * Math.tanh(k * depth);
  let low = 0;
  let high = 1;
  while (rate(high) < w2) high *= 2;
  for (let i = 0; i < 60; i++) {
    const mid = (low + high) / 2;
    if (rate(mid) < w2) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

/** Metres a second, and metres from one crest to the next. */
export function ripple(frequency: number, depth: number): { speed: number; wavelength: number } {
  const wavelength = (2 * Math.PI) / waveNumber(frequency, depth);
  return { speed: frequency * wavelength, wavelength };
}

export type Dipper = 'straight' | 'point' | 'two';
export type Obstacle = 'none' | 'wall' | 'gap' | 'shallow';

export interface TankSpec {
  dipper: Dipper;
  obstacle: Obstacle;
  /** Hz. */
  frequency: number;
  /** Millimetres. */
  depth: number;
  shallow: number;
  /** Centimetres. */
  gap: number;
  /** Degrees the barrier or the edge of the shallow part is turned from straight across. */
  slant: number;
}

/** Centimetres. Waves go to the right. */
export const TANK = { width: 36, height: 24 };
export const CELL = 0.16;
const NX = Math.round(TANK.width / CELL);
const NY = Math.round(TANK.height / CELL);
/** Cells at the edges that soak waves up, as the sloping beach of a real tank does. */
const BEACH = 16;
/** Where the dipper is, and the middle of whatever is in the way. */
export const DIPPER_AT = 3.4;
export const OBSTACLE_AT = 17;

export interface Tank {
  spec: TankSpec;
  nx: number;
  ny: number;
  /** Height now and one step ago. */
  now: Float32Array;
  before: Float32Array;
  /** (speed × step ÷ cell)², or zero inside a barrier. */
  courant: Float32Array;
  soak: Float32Array;
  driven: Int32Array;
  time: number;
  /** Seconds in each step. */
  dt: number;
  steps: number;
}

/** Centimetres past the middle line of the obstacle, measured square to it. */
export function pastEdge(spec: TankSpec, x: number, y: number): number {
  const a = (spec.slant * Math.PI) / 180;
  return (x - OBSTACLE_AT) * Math.cos(a) + (y - TANK.height / 2) * Math.sin(a);
}

export function startTank(spec: TankSpec): Tank {
  const deep = ripple(spec.frequency, spec.depth / 1000).speed * 100;
  const low = ripple(spec.frequency, spec.shallow / 1000).speed * 100;
  const dt = (0.6 * CELL) / Math.max(deep, low);
  const tank: Tank = {
    spec,
    nx: NX,
    ny: NY,
    now: new Float32Array(NX * NY),
    before: new Float32Array(NX * NY),
    courant: new Float32Array(NX * NY),
    soak: new Float32Array(NX * NY),
    driven: new Int32Array(0),
    time: 0,
    dt,
    steps: 0,
  };
  const a = (spec.slant * Math.PI) / 180;
  for (let j = 0; j < NY; j++) {
    for (let i = 0; i < NX; i++) {
      const x = (i + 0.5) * CELL;
      const y = (j + 0.5) * CELL;
      const past = pastEdge(spec, x, y);
      let speed = deep;
      if (spec.obstacle === 'shallow' && past > 0) speed = low;
      if ((spec.obstacle === 'wall' || spec.obstacle === 'gap') && Math.abs(past) < 0.35) {
        const along = -(x - OBSTACLE_AT) * Math.sin(a) + (y - TANK.height / 2) * Math.cos(a);
        if (spec.obstacle === 'wall' || Math.abs(along) > spec.gap / 2) speed = 0;
      }
      const k = j * NX + i;
      tank.courant[k] = ((speed * dt) / CELL) ** 2;
      const edge = Math.min(i, j, NX - 1 - i, NY - 1 - j);
      // Straight waves run along the long sides, so only their ends soak them up.
      const near = spec.dipper === 'straight' && spec.slant === 0 && spec.obstacle !== 'gap' ? Math.min(i, NX - 1 - i) : edge;
      tank.soak[k] = near < BEACH ? 0.16 * (1 - near / BEACH) ** 2 : 0;
    }
  }
  const i = Math.round(DIPPER_AT / CELL);
  const cells: number[] = [];
  if (spec.dipper === 'straight') for (let j = 0; j < NY; j++) cells.push(j * NX + i);
  else for (const y of spec.dipper === 'point' ? [0.5] : [0.36, 0.64]) for (let d = -1; d <= 1; d++) cells.push(Math.round(y * NY + d) * NX + i);
  tank.driven = Int32Array.from(cells);
  return tank;
}

/** Runs the tank on until its clock reads this many seconds. */
export function runTank(tank: Tank, until: number): void {
  const { nx, ny, courant, soak, driven, dt, spec } = tank;
  while (tank.time + dt / 2 < until) {
    const { now, before } = tank;
    const next = before;
    for (let j = 0; j < ny; j++) {
      const up = j === ny - 1 ? 0 : nx;
      const down = j === 0 ? 0 : -nx;
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        const c = courant[k];
        if (c === 0) continue;
        const h = now[k];
        // Nothing passes into a barrier or out of the side: the slope there is nought.
        const l = i > 0 && courant[k - 1] ? now[k - 1] : h;
        const r = i < nx - 1 && courant[k + 1] ? now[k + 1] : h;
        const u = up && courant[k + up] ? now[k + up] : h;
        const d = down && courant[k + down] ? now[k + down] : h;
        const s = soak[k];
        next[k] = (2 * h - (1 - s) * before[k] + c * (l + r + u + d - 4 * h)) / (1 + s);
      }
    }
    tank.time += dt;
    tank.steps++;
    // Eased in over the first two waves, so that it does not start with a splash.
    const w = 2 * Math.PI * spec.frequency * tank.time;
    const ease = Math.min(1, (spec.frequency * tank.time) / 2);
    for (const k of driven) next[k] = ease * Math.sin(w);
    tank.before = now;
    tank.now = next;
  }
}

// ------------------------------------------------------------------ particles

export type Shaking = 'sound' | 'rope' | 'water';

/**
 * Where a particle that belongs at (x, y) is at this moment. In sound it is
 * shaken along the way the wave goes; in a rope, across it; on water, round and
 * round, less and less the further down it is.
 */
export function shaken(kind: Shaking, x: number, y: number, t: number, wave: { size: number; wavelength: number; frequency: number }): { x: number; y: number } {
  const k = (2 * Math.PI) / wave.wavelength;
  const phase = k * x - 2 * Math.PI * wave.frequency * t;
  if (kind === 'sound') return { x: x + wave.size * Math.sin(phase), y };
  if (kind === 'rope') return { x, y: y + wave.size * Math.sin(phase) };
  const less = wave.size * Math.exp(k * Math.min(0, y));
  // Forwards at the crest and back in the trough, which is what makes crests sharp and troughs flat.
  return { x: x + less * Math.cos(phase), y: y + less * Math.sin(phase) };
}
