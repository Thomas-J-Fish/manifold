/* Particles that attract one another, in a flat box.
 *
 * Each pair pulls together from about three diameters away and pushes apart when
 * squeezed closer than one: the Morse potential, whose one free number, `grip`,
 * sets how far the pull reaches. That is all it takes. Cold, they lock into rows.
 * Warmed, the rows give way and they slide past each other. Warmer still, they
 * leave. Nothing in here knows what a solid is.
 *
 * Units: a particle's diameter, its mass, and the energy it takes to pull one pair
 * apart (one "bond"). Temperature is the average kinetic energy of a particle,
 * in bonds, which in a flat world is exactly kT.
 */

export interface BoxSpec {
  count: number;
  width: number;
  /** Height of the lid; where it starts, if it is free to move. */
  height: number;
  /** Push of the lid, per diameter of its width. Null for a fixed lid. */
  lid: number | null;
  /** How short the attraction is. Three and a half gives a liquid over a wide
   * range of temperature; ten gives none at all, and the solid sublimes. */
  grip: number;
  gravity: number;
  /** Temperature it is made at. */
  start: number;
  seed: number;
}

export interface Box {
  spec: BoxSpec;
  time: number;
  x: Float64Array;
  y: Float64Array;
  vx: Float64Array;
  vy: Float64Array;
  fx: Float64Array;
  fy: Float64Array;
  lid: number;
  lidSpeed: number;
  lidPush: number;
  /** Energy in the attractions, the walls and the height of the particles. */
  potential: number;
  /** Heat supplied so far, and what has been asked for and not yet handed over. */
  supplied: number;
  owed: number;
  pairs: Int32Array;
  pairCount: number;
  steps: number;
}

export const STEP = 0.01;
const REACH = 3;
const SKIN = 0.5;
const REFRESH = 10;
const WALL = 200;
/** How high up from the floor the heater reaches. */
const HEATED = 2.2;
const LID_MASS = 12;
/** Bonds it takes to pull a particle off the floor: about what a row of its own kind
 * would hold it with. It lets a liquid lie along the bottom instead of rolling up. */
const FLOOR = 2;
const FLOOR_GRIP = 3.5;

/** Numbers that look random and are the same every time. */
function shuffler(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

/** Energy of a pair this far apart, in bonds, and the force between them over the distance. */
export function pair(r: number, grip: number): { energy: number; push: number } {
  const q = Math.exp(-grip * (r - 1));
  const edge = Math.exp(-grip * (REACH - 1));
  return { energy: q * q - 2 * q - (edge * edge - 2 * edge), push: (2 * grip * (q * q - q)) / r };
}

export function createBox(spec: BoxSpec): Box {
  const n = spec.count;
  const random = shuffler(spec.seed);
  const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  const box: Box = {
    spec,
    time: 0,
    x: new Float64Array(n),
    y: new Float64Array(n),
    vx: new Float64Array(n),
    vy: new Float64Array(n),
    fx: new Float64Array(n),
    fy: new Float64Array(n),
    lid: spec.height,
    lidSpeed: 0,
    lidPush: 0,
    potential: 0,
    supplied: 0,
    owed: 0,
    pairs: new Int32Array(n * (n - 1)),
    pairCount: 0,
    steps: 0,
  };
  // Rows like oranges in a tray, which is where the attraction would put them.
  const apart = spec.grip > 4.5 ? 1 : 0.96;
  const across = Math.max(1, Math.floor((spec.width - 0.6) / apart));
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / across);
    box.x[i] = 0.5 + (i % across) * apart + (row % 2) * (apart / 2);
    box.y[i] = 0.5 + row * apart * 0.866;
    box.vx[i] = Math.sqrt(spec.start) * normal();
    box.vy[i] = Math.sqrt(spec.start) * normal();
  }
  if (spec.lid !== null) box.lid = Math.ceil(n / across) * apart * 0.866 + 1.4;
  neighbours(box);
  forces(box);
  return box;
}

function neighbours(box: Box): void {
  const { x, y, pairs } = box;
  const n = x.length;
  const far = (REACH + SKIN) ** 2;
  let count = 0;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const dx = x[i] - x[j];
      const dy = y[i] - y[j];
      if (dx * dx + dy * dy < far) {
        pairs[count++] = i;
        pairs[count++] = j;
      }
    }
  }
  box.pairCount = count;
}

function forces(box: Box): void {
  const { x, y, fx, fy, pairs } = box;
  const { grip, gravity, width } = box.spec;
  const edge = Math.exp(-grip * (REACH - 1));
  const shift = edge * edge - 2 * edge;
  let energy = 0;
  let push = 0;
  fx.fill(0);
  fy.fill(gravity ? -gravity : 0);
  for (let k = 0; k < box.pairCount; k += 2) {
    const i = pairs[k];
    const j = pairs[k + 1];
    const dx = x[i] - x[j];
    const dy = y[i] - y[j];
    const r2 = dx * dx + dy * dy;
    if (r2 > REACH * REACH) continue;
    const r = Math.sqrt(r2);
    const q = Math.exp(-grip * (r - 1));
    energy += q * q - 2 * q - shift;
    const f = (2 * grip * (q * q - q)) / r;
    fx[i] += f * dx;
    fy[i] += f * dy;
    fx[j] -= f * dx;
    fy[j] -= f * dy;
  }
  for (let i = 0; i < x.length; i++) {
    energy += gravity * y[i];
    const left = 0.5 - x[i];
    const right = x[i] - (width - 0.5);
    const low = 0.5 - y[i];
    const high = y[i] - (box.lid - 0.5);
    if (left > 0) {
      fx[i] += WALL * left;
      energy += (WALL * left * left) / 2;
    } else if (right > 0) {
      fx[i] -= WALL * right;
      energy += (WALL * right * right) / 2;
    }
    if (low > 0) {
      fy[i] += WALL * low;
      energy += (WALL * low * low) / 2 - FLOOR;
    } else if (low > -REACH) {
      const q = Math.exp(FLOOR_GRIP * low);
      const away = 1 - q;
      fy[i] -= 2 * FLOOR * FLOOR_GRIP * away * q;
      energy += FLOOR * (away * away - 1);
    }
    if (high > 0) {
      fy[i] -= WALL * high;
      push += WALL * high;
      energy += (WALL * high * high) / 2;
    }
  }
  box.potential = energy;
  box.lidPush = push;
}

export function kinetic(box: Box): number {
  let k = 0;
  for (let i = 0; i < box.vx.length; i++) k += box.vx[i] * box.vx[i] + box.vy[i] * box.vy[i];
  return k / 2;
}

/** Hands heat to the particles near the floor, or takes it from them. */
function warm(box: Box): void {
  let near = 0;
  const { y, vx, vy } = box;
  const hot = (i: number) => y[i] < HEATED;
  for (let i = 0; i < y.length; i++) if (hot(i)) near += (vx[i] * vx[i] + vy[i] * vy[i]) / 2;
  if (near < 0.2) return;
  // Never more than a twentieth of what they have at once, so nobody is stopped
  // dead or fired off. What is left waits for the next time.
  const give = Math.max(-0.05 * near, Math.min(0.05 * near, box.owed));
  const scale = Math.sqrt(1 + give / near);
  for (let i = 0; i < y.length; i++) {
    if (!hot(i)) continue;
    vx[i] *= scale;
    vy[i] *= scale;
  }
  box.owed -= give;
  box.supplied += give;
}

/** Works out where things stand again, after the particles have been put somewhere. */
export function refresh(box: Box): void {
  neighbours(box);
  forces(box);
}

/** Runs the box on for so many steps with this much heat supplied in each unit of time. */
export function advanceBox(box: Box, steps: number, power: number): void {
  const { x, y, vx, vy, fx, fy } = box;
  const { lid, width } = box.spec;
  const half = STEP / 2;
  for (let s = 0; s < steps; s++) {
    for (let i = 0; i < x.length; i++) {
      vx[i] += fx[i] * half;
      vy[i] += fy[i] * half;
      x[i] += vx[i] * STEP;
      y[i] += vy[i] * STEP;
    }
    if (lid !== null) {
      box.lidSpeed += ((box.lidPush - lid * width) / LID_MASS) * half;
      box.lid += box.lidSpeed * STEP;
    }
    box.steps++;
    if (box.steps % REFRESH === 0) neighbours(box);
    forces(box);
    for (let i = 0; i < x.length; i++) {
      vx[i] += fx[i] * half;
      vy[i] += fy[i] * half;
    }
    if (lid !== null) {
      box.lidSpeed += ((box.lidPush - lid * width) / LID_MASS) * half;
      // A real lid rubs. Without this it would bob for ever.
      box.lidSpeed *= 1 - 0.1 * STEP;
    }
    box.owed += power * STEP;
    if (box.owed !== 0 && box.steps % 10 === 0) warm(box);
    box.time += STEP;
  }
}

/** Brings the whole box to a temperature and lets it settle there, off the record. */
export function settle(box: Box, temperature: number, duration: number): void {
  const n = box.x.length;
  const goes = Math.round(duration / 0.5);
  for (let k = 0; k < goes; k++) {
    advanceBox(box, 50, 0);
    const now = kinetic(box) / n;
    const scale = Math.sqrt(Math.max(0.5, Math.min(1.5, 1 + 0.3 * (temperature / Math.max(1e-9, now) - 1))));
    for (let i = 0; i < n; i++) {
      box.vx[i] *= scale;
      box.vy[i] *= scale;
    }
  }
  box.time = 0;
  box.supplied = 0;
  box.owed = 0;
}

/** Neighbours close enough to be touching, on average: six in a perfect solid. */
export function touching(box: Box): number {
  let count = 0;
  for (let k = 0; k < box.pairCount; k += 2) {
    const dx = box.x[box.pairs[k]] - box.x[box.pairs[k + 1]];
    const dy = box.y[box.pairs[k]] - box.y[box.pairs[k + 1]];
    if (dx * dx + dy * dy < 1.4 * 1.4) count += 2;
  }
  return count / box.x.length;
}
