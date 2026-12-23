/* Constrained planar mechanics.
 *
 * The sandbox lets a student assemble point masses, rigid rods, ropes,
 * springs, pulleys and surfaces, then watch the assembly move. That means the
 * engine has to be *correct*, not merely plausible: the whole pedagogical
 * point is that the simulated pendulum period agrees with 2π√(L/g), that the
 * block on the incline starts sliding at exactly tan⁻¹μ, and that the
 * measured tension in an Atwood machine matches 2m₁m₂g/(m₁+m₂). A springy
 * "close enough" solver of the kind games use would quietly teach wrong
 * physics.
 *
 * So constraints are enforced with Lagrange multipliers rather than stiff
 * penalty springs. For coordinates q and constraints C(q) = 0 with Jacobian
 * J = ∂C/∂q, differentiating C twice gives J·a = −J̇·v, and Newton's second
 * law with the constraint reaction gives M·a = F + Jᵀλ. Stacking them:
 *
 *     ⎡ M  −Jᵀ ⎤ ⎡ a ⎤   ⎡        F        ⎤
 *     ⎣ J   0  ⎦ ⎣ λ ⎦ = ⎣ −J̇v − 2ζωĊ − ω²C ⎦
 *
 * one small dense solve per evaluation. The multipliers λ are not a numerical
 * artefact to be discarded — they *are* the tensions and normal forces, which
 * is what makes "measure the tension in this rod" an exact readout rather
 * than a finite difference.
 *
 * The trailing terms on the right are Baumgarte stabilisation, and they are
 * deliberately mild: the real defence against drift is the explicit position
 * and velocity projection after each step, which pulls the state back onto
 * the constraint manifold to machine precision. Baumgarte alone is a
 * notorious source of spurious energy; projection alone leaves the integrator
 * fighting a discontinuity. Together they hold a rod's length constant to
 * about 1e-15 over a minute of simulated swinging.
 *
 * Energy is kept as a set of accounts rather than as one number. Work done
 * against friction, drag and dashpots, and whatever an impact or a snatching
 * rope takes out of the motion, is added up as it happens and credited to a
 * thermal store. It is integrated alongside the motion with the same fourth-
 * order weights, not found by subtracting what is left from what there was, so
 * "the total stays level" is a result the run has to earn. If the integrator
 * drifted, the total would drift with it and say so.
 *
 * What this engine deliberately does not model, and why:
 *   · Bodies are point masses, not rigid bodies with a moment of inertia. A
 *     rod is a massless constraint between two masses. That covers every
 *     set-up in the brief — multi-jointed pendulums, spring-block-surface,
 *     Atwood machines — and avoids the substantially harder contact problem
 *     that arrives with rotation. A compound pendulum is built as a chain.
 *   · One surface per body at a time. A block wedged into a corner by two
 *     surfaces is a linear complementarity problem; a block resting on one
 *     surface is a linear system. The sandbox is for the second kind.
 *   · Masses meet each other as smooth discs: the push between them is along
 *     the line of centres, with no friction and no spin. An impact takes no
 *     time at all, so it has an impulse but no force to plot; put a spring
 *     between the two when the force–time graph is the point.
 *   · Past its limit of proportionality a spring follows one typical curve,
 *     and the limit of proportionality and the elastic limit are taken to be
 *     the same point. Real springs separate the two slightly, and each has a
 *     curve of its own.
 */

import { DenseSolver } from './linsolve';

// ------------------------------------------------------------------ the scene

export type BodyKind = 'mass' | 'anchor';

export interface Body {
  id: string;
  kind: BodyKind;
  /** Position at t = 0, in metres. */
  x: number;
  y: number;
  /** Velocity at t = 0, in m/s. Ignored for anchors. */
  vx: number;
  vy: number;
  /** Kilograms. Ignored for anchors. */
  mass: number;
  /** Drawn radius in metres; also the contact radius against surfaces. */
  radius: number;
  label: string;
  colour: string;
  /** How a mass is drawn. It meets things as a disc either way. */
  shape?: 'ball' | 'block';
}

export type LinkKind = 'rod' | 'rope' | 'spring';

/** What a spring does at its ends: both ways, or only one of them. A spring
 * two trolleys merely rest against can push and not pull; an elastic string
 * can pull and not push. */
export type SpringActs = 'both' | 'push' | 'pull';

export interface Link {
  id: string;
  kind: LinkKind;
  a: string;
  b: string;
  /**
   * Rod length, rope maximum length, or spring natural length, in metres.
   * `null` means "whatever the two bodies are apart when the run starts",
   * which is what you want while dragging pieces around on the grid.
   */
  length: number | null;
  /** N/m. Springs only. */
  stiffness: number;
  /** N·s/m, a dashpot in parallel with the spring. Springs only. */
  damping: number;
  /** Springs only; missing means it both pushes and pulls. */
  acts?: SpringActs;
  /**
   * The force in newtons at the limit of proportionality. Stretched past it,
   * the spring gives more easily and does not come all the way back. Missing
   * or `null` is a spring that never reaches a limit.
   */
  limit?: number | null;
  label: string;
  colour: string;
}

export interface Surface {
  id: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Kinetic and static coefficients of friction. */
  muK: number;
  muS: number;
  /** Coefficient of restitution for impacts, 0 = perfectly inelastic. */
  restitution: number;
  /** Swaps which side of the line is solid. A surface is solid from one side
   * only, so something thrown up from underneath passes through it. */
  flip: boolean;
  label: string;
  colour: string;
}

export interface Pulley {
  id: string;
  /** The fixed axle the rope runs over. */
  x: number;
  y: number;
  a: string;
  b: string;
  /** Total rope length; `null` measures it from the starting positions. */
  length: number | null;
  radius: number;
  label: string;
  colour: string;
}

/**
 * How a push varies while it is on.
 *   steady — the same size throughout
 *   build  — grows evenly from nothing to full size, then stays there
 *   pulse  — grows to full size halfway through, then fades away again
 *   repeat — back and forth, size × sin(2πft)
 */
export type PushShape = 'steady' | 'build' | 'pulse' | 'repeat';

/** A force from outside the bench: a hand, an engine, a motor. */
export interface Push {
  id: string;
  /** The mass it acts on. */
  body: string;
  /** Newtons, at its largest. */
  size: number;
  /** Direction in degrees, anticlockwise from "to the right". */
  angle: number;
  shape: PushShape;
  /** When it starts, in seconds. */
  from: number;
  /** When it stops, or reaches full size for `build`. `null` never stops. */
  to: number | null;
  /** Repeats per second, for `repeat`. */
  frequency: number;
  label: string;
  colour: string;
}

export type DragMode = 'none' | 'linear' | 'quadratic';

/* The later fields are optional so that a scene written before they existed is
 * still a complete world, and means what it always meant: no pushes, nothing
 * counted in a chemical store, heights measured from y = 0, and masses that
 * pass through one another. */
export interface MechanicsWorld {
  /** Downward acceleration, m/s². 9.81 on Earth, 1.62 on the Moon. */
  gravity: number;
  dragMode: DragMode;
  /** N·s/m for linear drag, N·s²/m² for quadratic. */
  dragCoefficient: number;
  bodies: Body[];
  links: Link[];
  surfaces: Surface[];
  pulleys: Pulley[];
  pushes?: Push[];
  /** Do masses hit each other, or pass through? */
  collide?: boolean;
  /** Coefficient of restitution between masses: 0 they stay together, 1 no
   * kinetic energy is lost. */
  bounce?: number;
  /** The drag coefficient changes to `dragLater` at `dragChangeAt` seconds: a
   * parachute opening. `null` leaves it alone. */
  dragChangeAt?: number | null;
  dragLater?: number;
  /** Joules in the pushers' chemical store at the start. When it is empty they
   * stop. 0 means it is not being counted. */
  chemical?: number;
  /** The height that counts as no gravitational energy, in metres. */
  datum?: number;
}

// ------------------------------------------------------------------ prepared form

interface PreparedLink {
  index: number;
  kind: LinkKind;
  /** Index into the free-body list, or −1 when the endpoint is an anchor. */
  ai: number;
  bi: number;
  /** World position of the endpoint when it is an anchor. */
  ax: number;
  ay: number;
  bx: number;
  by: number;
  length: number;
  stiffness: number;
  damping: number;
  acts: SpringActs;
  /** Extension at the limit of proportionality; Infinity when there is none. */
  limit: number;
}

interface PreparedPush extends Push {
  /** Index into the free-body list. */
  i: number;
  ux: number;
  uy: number;
}

interface PreparedPulley {
  index: number;
  ai: number;
  bi: number;
  /** World position of each end when that end is an anchor rather than a mass. */
  ax: number;
  ay: number;
  bx: number;
  by: number;
  px: number;
  py: number;
  length: number;
}

interface PreparedSurface {
  index: number;
  x0: number;
  y0: number;
  /** Unit tangent and the segment length. */
  ux: number;
  uy: number;
  len: number;
  /** Outward unit normal: the solid side is the side this points away from. */
  nx: number;
  ny: number;
  muK: number;
  muS: number;
  restitution: number;
}

export interface PreparedWorld {
  world: MechanicsWorld;
  /** Bodies that actually move, in a stable order. */
  free: Body[];
  freeIndexById: Map<string, number>;
  mass: Float64Array;
  radius: Float64Array;
  links: PreparedLink[];
  pulleys: PreparedPulley[];
  surfaces: PreparedSurface[];
  pushes: PreparedPush[];
  /** Pairs of masses that can meet, as indices into the free list. Two masses
   * on the two ends of a rod never can, so they are left out. */
  pairs: [number, number][];
  bounce: number;
  /** Human-readable reasons the scene cannot be simulated. */
  problems: string[];
  /** Initial state vectors, length 2·free.length. */
  q0: Float64Array;
  v0: Float64Array;
  /**
   * Below this tangential speed a body on a surface is treated as stationary
   * and held by a static-friction constraint rather than a sliding force.
   *
   * It has to scale with the step size. Kinetic friction changes the speed by
   * μg·dt each step, so any fixed threshold smaller than that is unreachable:
   * the body overshoots zero, friction reverses, and it chatters about the
   * origin forever instead of stopping. Set from the step size in
   * `createTrajectory`; the solver's break-away check means erring large is
   * safe, since a body that friction cannot actually hold is released again on
   * the same step.
   */
  stickSpeed: number;
}

/** The solid side of a surface before any flip: up, or to the right when it is
 * exactly upright. Which way it happened to be drawn is not a fact about it. */
function surfaceNormal(dx: number, dy: number): [number, number] {
  const len = Math.hypot(dx, dy) || 1;
  let nx = -dy / len;
  let ny = dx / len;
  if (ny < 0 || (Math.abs(ny) < 1e-12 && nx < 0)) {
    nx = -nx;
    ny = -ny;
  }
  return [nx, ny];
}

/**
 * Should a surface just drawn be solid on the other side?
 *
 * A floor or a ramp is solid from above. A wall has no above, so it should face
 * whatever is on the bench: put up the other way round, everything would pass
 * straight through it.
 */
export function wallNeedsFlip(x0: number, y0: number, x1: number, y1: number, bodies: Body[]): boolean {
  if (Math.abs(x1 - x0) > 0.3 * Math.abs(y1 - y0)) return false;
  const [nx, ny] = surfaceNormal(x1 - x0, y1 - y0);
  let side = 0;
  for (const b of bodies) if (b.kind === 'mass') side += (b.x - x0) * nx + (b.y - y0) * ny;
  return side < 0;
}

const distance = (ax: number, ay: number, bx: number, by: number): number =>
  Math.hypot(ax - bx, ay - by);

/**
 * Turns the user's scene into indexed arrays and reports anything that would
 * make the run meaningless. Anchors are removed from the coordinate vector
 * entirely rather than given a huge mass: an infinitely stiff mass ratio is
 * exactly the kind of thing that turns a well-conditioned solve into a badly
 * conditioned one, and the anchor's position is a constant the constraint rows
 * can simply read.
 */
export function prepare(world: MechanicsWorld): PreparedWorld {
  const problems: string[] = [];
  const byId = new Map(world.bodies.map((b) => [b.id, b]));
  const free = world.bodies.filter((b) => b.kind === 'mass');
  const freeIndexById = new Map(free.map((b, i) => [b.id, i]));

  const n = free.length;
  const mass = new Float64Array(n);
  const radius = new Float64Array(n);
  const q0 = new Float64Array(2 * n);
  const v0 = new Float64Array(2 * n);
  for (let i = 0; i < n; i++) {
    const b = free[i];
    if (!(b.mass > 0)) problems.push(`${b.label || 'A mass'} needs a positive mass.`);
    mass[i] = b.mass > 0 ? b.mass : 1;
    radius[i] = Math.max(0, b.radius);
    q0[2 * i] = b.x;
    q0[2 * i + 1] = b.y;
    v0[2 * i] = b.vx;
    v0[2 * i + 1] = b.vy;
  }

  const links: PreparedLink[] = [];
  world.links.forEach((l, index) => {
    const a = byId.get(l.a);
    const b = byId.get(l.b);
    if (!a || !b) {
      problems.push(`${l.label || 'A link'} is not attached at both ends.`);
      return;
    }
    if (a.id === b.id) {
      problems.push(`${l.label || 'A link'} joins a body to itself.`);
      return;
    }
    if (a.kind === 'anchor' && b.kind === 'anchor') {
      problems.push(`${l.label || 'A link'} joins two fixed points, so nothing can move.`);
      return;
    }
    const natural = l.length === null ? distance(a.x, a.y, b.x, b.y) : l.length;
    if (l.kind !== 'spring' && !(natural > 0)) {
      problems.push(`${l.label || 'A link'} has zero length.`);
      return;
    }
    if (l.kind === 'spring' && !(l.stiffness > 0)) {
      problems.push(`${l.label || 'A spring'} needs a positive stiffness.`);
      return;
    }
    links.push({
      index,
      kind: l.kind,
      ai: freeIndexById.get(a.id) ?? -1,
      bi: freeIndexById.get(b.id) ?? -1,
      ax: a.x,
      ay: a.y,
      bx: b.x,
      by: b.y,
      length: natural,
      stiffness: l.stiffness,
      damping: l.damping,
      acts: l.acts ?? 'both',
      limit:
        l.kind === 'spring' && typeof l.limit === 'number' && l.limit > 0
          ? l.limit / l.stiffness
          : Infinity,
    });
  });

  const pulleys: PreparedPulley[] = [];
  world.pulleys.forEach((p, index) => {
    const a = byId.get(p.a);
    const b = byId.get(p.b);
    if (!a || !b) {
      problems.push(`${p.label || 'A pulley'} needs a mass on both sides.`);
      return;
    }
    const ai = freeIndexById.get(a.id) ?? -1;
    const bi = freeIndexById.get(b.id) ?? -1;
    if (ai < 0 && bi < 0) {
      problems.push(`${p.label || 'A pulley'} has fixed points on both sides.`);
      return;
    }
    const total =
      p.length === null ? distance(a.x, a.y, p.x, p.y) + distance(b.x, b.y, p.x, p.y) : p.length;
    pulleys.push({
      index,
      ai,
      bi,
      ax: a.x,
      ay: a.y,
      bx: b.x,
      by: b.y,
      px: p.x,
      py: p.y,
      length: total,
    });
  });

  const surfaces: PreparedSurface[] = [];
  world.surfaces.forEach((s, index) => {
    const dx = s.x1 - s.x0;
    const dy = s.y1 - s.y0;
    const len = Math.hypot(dx, dy);
    if (len < 1e-9) {
      problems.push(`${s.label || 'A surface'} has zero length.`);
      return;
    }
    const ux = dx / len;
    const uy = dy / len;
    let [nx, ny] = surfaceNormal(dx, dy);
    if (s.flip) {
      nx = -nx;
      ny = -ny;
    }
    surfaces.push({
      index,
      x0: s.x0,
      y0: s.y0,
      ux,
      uy,
      len,
      nx,
      ny,
      muK: Math.max(0, s.muK),
      muS: Math.max(s.muK, s.muS),
      restitution: Math.min(1, Math.max(0, s.restitution)),
    });
  });

  const pushes: PreparedPush[] = [];
  for (const p of world.pushes ?? []) {
    const i = freeIndexById.get(p.body);
    if (i === undefined) {
      problems.push(`${p.label || 'A push'} is not acting on a mass.`);
      continue;
    }
    const angle = (p.angle * Math.PI) / 180;
    pushes.push({ ...p, i, ux: Math.cos(angle), uy: Math.sin(angle) });
  }

  const pairs: [number, number][] = [];
  if (world.collide) {
    const rodded = new Set(
      links.filter((l) => l.kind === 'rod').flatMap((l) => [`${l.ai},${l.bi}`, `${l.bi},${l.ai}`]),
    );
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        if (!rodded.has(`${i},${j}`)) pairs.push([i, j]);
      }
    }
  }

  if (n === 0) problems.push('Add at least one mass — anchors alone cannot move.');

  return {
    world,
    free,
    freeIndexById,
    mass,
    radius,
    links,
    pulleys,
    surfaces,
    pushes,
    pairs,
    bounce: Math.min(1, Math.max(0, world.bounce ?? 1)),
    problems,
    q0,
    v0,
    stickSpeed: 1e-3,
  };
}

// ------------------------------------------------------------------ the run so far

/**
 * What the run has to remember that positions and velocities do not say: how
 * far each spring has been stretched, which side of each surface each mass is
 * on, and where the energy has gone.
 */
export interface RunState {
  /** Seconds, at the start of the step being taken. */
  t: number;
  /** 1 where body i is on the solid side of surface s; indexed i·S + s. */
  onTop: Uint8Array;
  /** Per link: the furthest it has been stretched, or its limit if that is
   * further. Beyond the limit this is what sets how much stretch is permanent. */
  reach: Float64Array;
  /** 1 for each rope, and each rope over a pulley, that is pulling and not
   * going slack. Without it, a length a billionth of a metre short of full
   * would count as slack: the masses would fall freely for one step, be caught
   * on the next, and lose a little energy to a jerk that never happened. */
  taut: Uint8Array;
  tautPulley: Uint8Array;
  /** Joules turned into thermal energy so far. */
  heat: number;
  /** Joules the pushes have put in, and taken out, kept apart: a hand slowing a
   * trolley down does not get its breakfast back. */
  supplied: number;
  absorbed: number;
}

export function startState(prep: PreparedWorld): RunState {
  const reach = new Float64Array(prep.world.links.length).fill(Infinity);
  for (const l of prep.links) if (l.kind === 'spring') reach[l.index] = l.limit;
  const onTop = new Uint8Array(prep.free.length * prep.surfaces.length);
  prep.surfaces.forEach((s, si) => {
    for (let i = 0; i < prep.free.length; i++) {
      const gap = (prep.q0[2 * i] - s.x0) * s.nx + (prep.q0[2 * i + 1] - s.y0) * s.ny - prep.radius[i];
      // Placed a little into the surface still means placed on it, as long as
      // the middle of the mass is on the solid side.
      if (gap >= -Math.max(prep.radius[i], CONTACT_TOL)) onTop[i * prep.surfaces.length + si] = 1;
    }
  });
  return {
    t: 0,
    onTop,
    reach,
    taut: new Uint8Array(prep.world.links.length),
    tautPulley: new Uint8Array(prep.world.pulleys.length),
    heat: 0,
    supplied: 0,
    absorbed: 0,
  };
}

// ------------------------------------------------------------------ pushes and drag

/** The size of a push at time t, in newtons, ignoring whether it is on. */
function pushSize(p: Push, t: number): number {
  switch (p.shape) {
    case 'steady':
      return p.size;
    case 'repeat':
      return p.size * Math.sin(2 * Math.PI * p.frequency * (t - p.from));
    case 'build': {
      const end = p.to ?? p.from + 1;
      return end > p.from ? p.size * Math.min(1, Math.max(0, (t - p.from) / (end - p.from))) : p.size;
    }
    case 'pulse': {
      const end = p.to ?? p.from + 1;
      if (!(end > p.from)) return 0;
      const s = (t - p.from) / (end - p.from);
      return p.size * Math.max(0, 1 - Math.abs(2 * s - 1));
    }
  }
}

/** Is it on at time t? A push that has just stopped is off. */
function pushOn(p: Push, t: number): boolean {
  if (t < p.from - 1e-9) return false;
  return p.shape === 'build' || p.to === null || t < p.to - 1e-9;
}

/**
 * The share of a step for which a push is on. A push that starts or stops part
 * way through a step acts at that share of its size for the whole of it, which
 * gives exactly the right impulse however the steps happen to fall.
 */
function pushShare(p: Push, t: number, dt: number): number {
  if (p.shape === 'pulse') return 1; // already falls to nothing at both ends
  const end = p.shape === 'build' || p.to === null ? Infinity : p.to;
  return Math.min(1, Math.max(0, (Math.min(t + dt, end) - Math.max(t, p.from)) / dt));
}

/** A push on its own, as seen at one instant: what an arrow should show. */
export function pushAt(p: Push, t: number): number {
  return pushOn(p, t) ? pushSize(p, t) : 0;
}

/** True once the pushers' chemical store has been counted down to nothing. */
export function chemicalSpent(world: MechanicsWorld, supplied: number): boolean {
  const start = world.chemical ?? 0;
  return start > 0 && supplied >= start - 1e-9 * start;
}

/** The drag coefficient at time t: a parachute may have opened. */
export function dragAt(world: MechanicsWorld, t: number): number {
  const at = world.dragChangeAt;
  return typeof at === 'number' && t >= at - 1e-9 ? (world.dragLater ?? world.dragCoefficient) : world.dragCoefficient;
}

// ------------------------------------------------------------------ springs

/**
 * The force along a spring, positive when it is stretched and pulling.
 *
 * Up to its limit L the spring is Hooke's law. Past it, each further newton
 * buys more stretch than the last: the curve leaves the straight line smoothly
 * and flattens, F = k[L + w·ln(1 + (e − L)/w)] with w = L/2, which is a typical
 * shape and not any particular spring's. Letting go again follows a straight
 * line of the original slope down from wherever it got to, so it reaches zero
 * force while still stretched. That leftover is the permanent extension.
 */
function springForce(l: PreparedLink, extension: number, reach: number): number {
  if (springSlack(l, extension, reach)) return 0;
  if (extension > reach) return springCurve(l, extension);
  if (reach > l.limit) return l.stiffness * (extension - permanentStretch(l, reach));
  return l.stiffness * extension;
}

const springCurve = (l: PreparedLink, e: number): number => {
  const w = l.limit / 2;
  return l.stiffness * (l.limit + w * Math.log1p((e - l.limit) / w));
};

/** A one-way spring that is not doing anything at the moment. */
function springSlack(l: PreparedLink, extension: number, reach: number): boolean {
  if (l.acts === 'both') return false;
  const beyond = extension - permanentStretch(l, reach);
  return l.acts === 'pull' ? beyond < 0 : beyond > 0;
}

/** How far it stays stretched with nothing pulling on it. */
function permanentStretch(l: PreparedLink, reach: number): number {
  return reach > l.limit && Number.isFinite(reach) ? reach - springCurve(l, reach) / l.stiffness : 0;
}

/** Energy it would give back if let go: what is in the elastic store. */
function springStore(l: PreparedLink, extension: number, reach: number): number {
  const f = springForce(l, extension, reach);
  return (f * f) / (2 * l.stiffness);
}

/** Energy that went into stretching it for good, from first use to `reach`:
 * the area under the loading curve less the part that comes back. */
function springLoss(l: PreparedLink, reach: number): number {
  if (!(reach > l.limit) || !Number.isFinite(reach)) return 0;
  const { stiffness: k, limit: L } = l;
  const w = L / 2;
  const s = (reach - L) / w;
  const area = 0.5 * k * L * L + k * L * (reach - L) + k * w * w * ((1 + s) * Math.log1p(s) - s);
  const f = springCurve(l, reach);
  return area - (f * f) / (2 * k);
}

function linkExtension(l: PreparedLink, q: Float64Array): number {
  const ax = l.ai >= 0 ? q[2 * l.ai] : l.ax;
  const ay = l.ai >= 0 ? q[2 * l.ai + 1] : l.ay;
  const bx = l.bi >= 0 ? q[2 * l.bi] : l.bx;
  const by = l.bi >= 0 ? q[2 * l.bi + 1] : l.by;
  return Math.hypot(ax - bx, ay - by) - l.length;
}

// ------------------------------------------------------------------ contacts

type ContactMode = 'none' | 'sliding' | 'stuck';

interface Contact {
  body: number;
  surface: number;
  mode: ContactMode;
  /** Signed gap: positive is clear of the surface. */
  gap: number;
  /** Velocity along the surface tangent. */
  vt: number;
  /** Filled in by the solve. */
  normalForce: number;
  frictionForce: number;
}

/** Two masses pressed together. */
export interface Touch {
  /** Indices into the free list; the push on `j` is along +n, on `i` along −n. */
  i: number;
  j: number;
  nx: number;
  ny: number;
  distance: number;
  gap: number;
  /** Rate at which they are separating. */
  opening: number;
  /** Sideways part of the relative velocity, squared. */
  slide2: number;
  force: number;
}

const CONTACT_TOL = 2e-3;
const TOUCH_TOL = 5e-4;
/** Masses closing more slowly than this, in m/s, are touching rather than
 * colliding: they press on each other and do not bounce. */
const TOUCH_SPEED = 0.02;

/**
 * Above this closing speed an arrival is an impact, not a resting contact.
 *
 * The distinction matters more than it looks. If a ball falling at 6 m/s is
 * given a resting-contact constraint the instant it touches, the solver
 * dutifully produces the enormous force needed to stop it within one step,
 * and the ball loses energy that a coefficient of restitution was supposed to
 * account for. Fast arrivals are left to the impulse code; slow ones — a ball
 * that has finished bouncing, a block being lowered onto a ramp — become
 * constraints, which is what stops a settled object from jittering.
 */
const IMPACT_SPEED = 0.1;

/**
 * Finds at most one supporting surface per body: the one it is nearest to
 * being in contact with, among those it is actually over.
 */
function findContacts(prep: PreparedWorld, q: Float64Array, v: Float64Array, state: RunState): Contact[] {
  const out: Contact[] = [];
  const sides = prep.surfaces.length;
  for (let i = 0; i < prep.free.length; i++) {
    const px = q[2 * i];
    const py = q[2 * i + 1];
    let best: Contact | null = null;
    for (let si = 0; si < sides; si++) {
      const s = prep.surfaces[si];
      if (!state.onTop[i * sides + si]) continue;
      const rx = px - s.x0;
      const ry = py - s.y0;
      const along = rx * s.ux + ry * s.uy;
      // A body past the end of a ramp has left it. Corner contact would need a
      // second constraint direction and is out of scope; the body simply flies
      // off the end, which is the physically sensible thing anyway.
      if (along < -CONTACT_TOL || along > s.len + CONTACT_TOL) continue;
      const gap = rx * s.nx + ry * s.ny - prep.radius[i];
      if (gap > CONTACT_TOL) continue;
      const vn = v[2 * i] * s.nx + v[2 * i + 1] * s.ny;
      if (vn < -IMPACT_SPEED) continue;
      const vt = v[2 * i] * s.ux + v[2 * i + 1] * s.uy;
      if (!best || gap > best.gap) {
        best = {
          body: i,
          surface: s.index,
          // Nothing sticks to a surface with no friction to hold it by.
          mode: s.muS > 0 && Math.abs(vt) < prep.stickSpeed ? 'stuck' : 'sliding',
          gap,
          vt,
          normalForce: 0,
          frictionForce: 0,
        };
      }
    }
    if (best) out.push(best);
  }
  return out;
}

/** Masses resting against each other, or being pushed along together. */
function findTouches(prep: PreparedWorld, q: Float64Array, v: Float64Array): Touch[] {
  const out: Touch[] = [];
  for (const [i, j] of prep.pairs) {
    const dx = q[2 * j] - q[2 * i];
    const dy = q[2 * j + 1] - q[2 * i + 1];
    const reach = prep.radius[i] + prep.radius[j];
    if (Math.abs(dx) > reach + TOUCH_TOL || Math.abs(dy) > reach + TOUCH_TOL) continue;
    const distance = Math.hypot(dx, dy);
    const gap = distance - reach;
    if (gap > TOUCH_TOL || distance < 1e-9) continue;
    const nx = dx / distance;
    const ny = dy / distance;
    const rvx = v[2 * j] - v[2 * i];
    const rvy = v[2 * j + 1] - v[2 * i + 1];
    const opening = rvx * nx + rvy * ny;
    if (opening < -TOUCH_SPEED) continue; // an impact, and left to the impulse code
    out.push({
      i,
      j,
      nx,
      ny,
      distance,
      gap,
      opening,
      slide2: Math.max(0, rvx * rvx + rvy * rvy - opening * opening),
      force: 0,
    });
  }
  return out;
}

/**
 * Keeps track of which side of each surface each mass is on.
 *
 * A mass gets to the solid side by being clear of the surface on that side, and
 * stays there until it goes round an end. Anything arriving from the other side
 * is left alone, which is what lets a ball be thrown up past a shelf, or a
 * trolley be rolled underneath one, instead of being snatched onto the top.
 */
function noteSides(prep: PreparedWorld, q: Float64Array, state: RunState): void {
  const sides = prep.surfaces.length;
  for (let i = 0; i < prep.free.length; i++) {
    for (let si = 0; si < sides; si++) {
      const s = prep.surfaces[si];
      const rx = q[2 * i] - s.x0;
      const ry = q[2 * i + 1] - s.y0;
      const gap = rx * s.nx + ry * s.ny - prep.radius[i];
      const at = i * sides + si;
      if (gap >= -1e-9) state.onTop[at] = 1;
      else {
        const along = rx * s.ux + ry * s.uy;
        if ((along < 0 || along > s.len) && gap < -CONTACT_TOL) state.onTop[at] = 0;
      }
    }
  }
}

// ------------------------------------------------------------------ the solve

/** One constraint row, in the form the assembler consumes. */
interface Row {
  /** (body index, dx, dy) triples — the non-zero blocks of this row of J. */
  entries: { i: number; jx: number; jy: number }[];
  /** Constraint violation C and its rate Ċ, for stabilisation. */
  c: number;
  cdot: number;
  /** The −J̇v term. */
  jdotv: number;
  /** Which scene object this row's multiplier reports a force for. */
  owner:
    | { kind: 'link'; index: number }
    | { kind: 'pulley'; index: number }
    | { kind: 'contactN' | 'contactT'; contact: number }
    | { kind: 'touch'; touch: number };
  /** Unilateral rows are dropped when their multiplier takes the wrong sign. */
  unilateral: 0 | 1 | -1;
}

export interface Derivatives {
  a: Float64Array;
  linkForce: Float64Array;
  pulleyForce: Float64Array;
  contacts: Contact[];
  touches: Touch[];
  /** Watts being turned into heat, and being put in and taken out by pushes. */
  heating: number;
  supplying: number;
  absorbing: number;
  ok: boolean;
}

const OMEGA = 6;
const ZETA = 1;

/**
 * Assembles the constraint rows that are currently active and solves the
 * saddle-point system for accelerations and multipliers.
 *
 * The active set is decided inside this function rather than once per step,
 * because whether a rope is taut or a block has lifted off is a fact about the
 * *forces*, which are not known until the system has been solved. Rows whose
 * multiplier comes out with the wrong sign are dropped and the system is
 * re-solved — at most a few passes, since each pass strictly shrinks the set.
 */
export function evaluate(
  prep: PreparedWorld,
  q: Float64Array,
  v: Float64Array,
  solver: DenseSolver,
  scratch: Float64Array,
  state: RunState,
  /** The moment this is being asked about; within the step from `state.t`. */
  t: number,
  /** How much of each push to apply; `null` means "as it is at time t". */
  shares: Float64Array | null,
): Derivatives {
  const n = prep.free.length;
  const dof = 2 * n;
  const { mass, world } = prep;
  let heating = 0;
  let supplying = 0;
  let absorbing = 0;

  const force = new Float64Array(dof);
  const linkForce = new Float64Array(world.links.length);
  const pulleyForce = new Float64Array(world.pulleys.length);

  // ---- external forces -------------------------------------------------
  for (let i = 0; i < n; i++) force[2 * i + 1] -= mass[i] * world.gravity;

  // The coefficient is the one the step began with, so a parachute opening is a
  // change between steps and never half way through one.
  const b = world.dragMode === 'none' ? 0 : dragAt(world, state.t);
  if (b > 0) {
    for (let i = 0; i < n; i++) {
      const vx = v[2 * i];
      const vy = v[2 * i + 1];
      const each = world.dragMode === 'linear' ? b : b * Math.hypot(vx, vy);
      force[2 * i] -= each * vx;
      force[2 * i + 1] -= each * vy;
      heating += each * (vx * vx + vy * vy);
    }
  }

  const spent = !shares && chemicalSpent(world, state.supplied);
  prep.pushes.forEach((p, pi) => {
    if (spent) return;
    const size = shares ? shares[pi] * pushSize(p, t) : pushAt(p, t);
    if (size === 0) return;
    force[2 * p.i] += size * p.ux;
    force[2 * p.i + 1] += size * p.uy;
    const power = size * (p.ux * v[2 * p.i] + p.uy * v[2 * p.i + 1]);
    if (power >= 0) supplying += power;
    else absorbing -= power;
  });

  const point = (idx: number, fx: number, fy: number, out: [number, number]) => {
    if (idx >= 0) {
      out[0] = q[2 * idx];
      out[1] = q[2 * idx + 1];
    } else {
      out[0] = fx;
      out[1] = fy;
    }
  };
  const vel = (idx: number, out: [number, number]) => {
    if (idx >= 0) {
      out[0] = v[2 * idx];
      out[1] = v[2 * idx + 1];
    } else {
      out[0] = 0;
      out[1] = 0;
    }
  };

  const pa: [number, number] = [0, 0];
  const pb: [number, number] = [0, 0];
  const va: [number, number] = [0, 0];
  const vb: [number, number] = [0, 0];

  for (const l of prep.links) {
    if (l.kind !== 'spring') continue;
    point(l.ai, l.ax, l.ay, pa);
    point(l.bi, l.bx, l.by, pb);
    const dx = pa[0] - pb[0];
    const dy = pa[1] - pb[1];
    const len = Math.hypot(dx, dy);
    if (len < 1e-12) continue;
    const ux = dx / len;
    const uy = dy / len;
    vel(l.ai, va);
    vel(l.bi, vb);
    const closing = (va[0] - vb[0]) * ux + (va[1] - vb[1]) * uy;
    // Positive = the spring is stretched and pulling its ends together. The
    // dashpot is part of the spring, so it lets go when the spring does.
    const extension = len - l.length;
    const reach = state.reach[l.index];
    const dashpot = springSlack(l, extension, reach) ? 0 : l.damping * closing;
    const magnitude = springForce(l, extension, reach) + dashpot;
    heating += dashpot * closing;
    linkForce[l.index] = magnitude;
    if (l.ai >= 0) {
      force[2 * l.ai] -= magnitude * ux;
      force[2 * l.ai + 1] -= magnitude * uy;
    }
    if (l.bi >= 0) {
      force[2 * l.bi] += magnitude * ux;
      force[2 * l.bi + 1] += magnitude * uy;
    }
  }

  // ---- candidate constraint rows ---------------------------------------
  const contacts = findContacts(prep, q, v, state);
  const touches = findTouches(prep, q, v);
  const rows: Row[] = [];

  for (const l of prep.links) {
    if (l.kind === 'spring') continue;
    point(l.ai, l.ax, l.ay, pa);
    point(l.bi, l.bx, l.by, pb);
    const dx = pa[0] - pb[0];
    const dy = pa[1] - pb[1];
    const len2 = dx * dx + dy * dy;
    const len = Math.sqrt(len2);
    if (l.kind === 'rope' && !state.taut[l.index] && len < l.length - 1e-9) continue; // slack: no row at all
    vel(l.ai, va);
    vel(l.bi, vb);
    const rvx = va[0] - vb[0];
    const rvy = va[1] - vb[1];

    // The squared form C = (|d|² − L²)/2 has exact, cheap derivatives:
    // ∂C/∂p_a = d and J̇v = |v_a − v_b|². The unsquared form needs the
    // derivative of a normalisation and buys nothing.
    const entries: Row['entries'] = [];
    if (l.ai >= 0) entries.push({ i: l.ai, jx: dx, jy: dy });
    if (l.bi >= 0) entries.push({ i: l.bi, jx: -dx, jy: -dy });
    if (entries.length === 0) continue;

    rows.push({
      entries,
      // Normalised by the length so the stabilisation gains stay dimensionally
      // comparable across a 5 cm spring and a 5 m rope.
      c: (len2 - l.length * l.length) / (2 * l.length),
      cdot: (dx * rvx + dy * rvy) / l.length,
      jdotv: rvx * rvx + rvy * rvy,
      owner: { kind: 'link', index: l.index },
      unilateral: l.kind === 'rope' ? -1 : 0,
    });
  }

  for (const p of prep.pulleys) {
    // The fallback is the *anchor's* position, not the peg's. Reaching for the
    // peg here collapses the rope run to zero length and silently drops the
    // constraint, so a mass hung from a rope whose other end is tied off would
    // fall as though the rope were not there.
    point(p.ai, p.ax, p.ay, pa);
    point(p.bi, p.bx, p.by, pb);
    const ax = pa[0] - p.px;
    const ay = pa[1] - p.py;
    const bx = pb[0] - p.px;
    const by = pb[1] - p.py;
    const ra = Math.hypot(ax, ay);
    const rb = Math.hypot(bx, by);
    if (ra < 1e-9 || rb < 1e-9) continue;
    const uax = ax / ra;
    const uay = ay / ra;
    const ubx = bx / rb;
    const uby = by / rb;
    const total = ra + rb;
    if (!state.tautPulley[p.index] && total < p.length - 1e-9) continue; // slack rope over the pulley

    vel(p.ai, va);
    vel(p.bi, vb);
    const radialA = va[0] * uax + va[1] * uay;
    const radialB = vb[0] * ubx + vb[1] * uby;

    const entries: Row['entries'] = [];
    if (p.ai >= 0) entries.push({ i: p.ai, jx: uax, jy: uay });
    if (p.bi >= 0) entries.push({ i: p.bi, jx: ubx, jy: uby });
    if (entries.length === 0) continue;

    // d/dt of a radial unit vector contributes the transverse kinetic term.
    const jdotv =
      (va[0] * va[0] + va[1] * va[1] - radialA * radialA) / ra +
      (vb[0] * vb[0] + vb[1] * vb[1] - radialB * radialB) / rb;

    rows.push({
      entries,
      c: total - p.length,
      cdot: radialA + radialB,
      jdotv,
      owner: { kind: 'pulley', index: p.index },
      unilateral: -1,
    });
  }

  contacts.forEach((contact, ci) => {
    const s = prep.surfaces.find((x) => x.index === contact.surface);
    if (!s) return;
    rows.push({
      entries: [{ i: contact.body, jx: s.nx, jy: s.ny }],
      c: contact.gap,
      cdot: v[2 * contact.body] * s.nx + v[2 * contact.body + 1] * s.ny,
      jdotv: 0,
      owner: { kind: 'contactN', contact: ci },
      unilateral: 1,
    });
    if (contact.mode === 'stuck') {
      // Static friction as a constraint, not a force. This is what makes the
      // block on the ramp sit *exactly* still below the critical angle instead
      // of creeping, and it hands back the required friction force as its own
      // multiplier — which is precisely the quantity a student is asked to
      // compare against μN.
      rows.push({
        entries: [{ i: contact.body, jx: s.ux, jy: s.uy }],
        c: 0,
        cdot: contact.vt,
        jdotv: 0,
        owner: { kind: 'contactT', contact: ci },
        unilateral: 0,
      });
    }
  });

  touches.forEach((touch, ti) => {
    rows.push({
      entries: [
        { i: touch.i, jx: -touch.nx, jy: -touch.ny },
        { i: touch.j, jx: touch.nx, jy: touch.ny },
      ],
      c: touch.gap,
      cdot: touch.opening,
      jdotv: touch.slide2 / touch.distance,
      owner: { kind: 'touch', touch: ti },
      unilateral: 1,
    });
  });

  // ---- solve, dropping rows whose multiplier has the wrong sign ---------
  /* Two blocks on a rough floor, touching each other or joined by a bar, are
   * held still twice over: by the floor under each, and by each other. How the
   * load is split between the two floors is not something rigid bodies can say,
   * and the equations are singular. Letting static friction give by a hundred-
   * millionth part, and the touching faces by a hundredth of that, settles it:
   * the floors share the load evenly. It is only done when the question can
   * arise. */
  const stuck = contacts.filter((c) => c.mode === 'stuck').length;
  const joined = rows.some((r) => r.owner.kind === 'link' || r.owner.kind === 'pulley');
  const soft = touches.length > 0 || (stuck > 1 && joined);

  let active = rows;
  let a: Float64Array = new Float64Array(dof);
  let ok = true;
  const withFriction = new Float64Array(dof);
  // Friction depends on the normal force, so the first solve goes without it
  // and finds the normal forces, and each one after that applies it. For a
  // straight surface that is exact rather than approximate: friction acts along
  // the tangent and contributes nothing to the equation the normal came from.
  let sliding = false;

  for (let pass = 0; pass < 8 + 2 * rows.length; pass++) {
    withFriction.set(force);
    if (sliding) {
      for (const contact of contacts) {
        if (contact.mode !== 'sliding') continue;
        const s = surfaceOf(prep, contact);
        if (!s) continue;
        contact.frictionForce =
          s.muK > 0 && contact.normalForce > 0 ? s.muK * contact.normalForce * (contact.vt > 0 ? -1 : 1) : 0;
        withFriction[2 * contact.body] += contact.frictionForce * s.ux;
        withFriction[2 * contact.body + 1] += contact.frictionForce * s.uy;
      }
    }
    const solution = solveRows(prep, solver, scratch, withFriction, active, soft);
    if (!solution) {
      ok = false;
      a.fill(0);
      break;
    }

    // Drop the single worst sign violation and try again. Removing them all at
    // once can chatter between two states that are each individually invalid.
    let worst = -1;
    let worstMagnitude = 1e-9;
    for (let r = 0; r < active.length; r++) {
      const row = active[r];
      if (row.unilateral === 0) continue;
      const lambda = solution[dof + r];
      const violation = row.unilateral === 1 ? -lambda : lambda;
      if (violation > worstMagnitude) {
        worstMagnitude = violation;
        worst = r;
      }
    }
    if (worst >= 0) {
      const { owner } = active[worst];
      active = active.filter((_, r) => r !== worst);
      if (owner.kind === 'link') linkForce[owner.index] = 0;
      if (owner.kind === 'pulley') pulleyForce[owner.index] = 0;
      if (owner.kind === 'touch') touches[owner.touch].force = 0;
      // Losing the normal row means the body has left the surface, so its
      // friction row has to go with it or the body would keep being dragged
      // along a surface it is no longer touching.
      if (owner.kind === 'contactN') {
        const ci = owner.contact;
        active = active.filter((r) => !(r.owner.kind === 'contactT' && r.owner.contact === ci));
        contacts[ci].mode = 'none';
        contacts[ci].normalForce = 0;
        contacts[ci].frictionForce = 0;
      }
      continue;
    }

    a = solution.slice(0, dof);
    for (let r = 0; r < active.length; r++) {
      const { owner } = active[r];
      const lambda = solution[dof + r];
      switch (owner.kind) {
        case 'link': {
          const l = prep.links.find((x) => x.index === owner.index);
          // λ multiplies d, whose magnitude is the current length; a taut
          // rod pulls its endpoints together, which is λ < 0.
          linkForce[owner.index] = l ? -lambda * l.length : -lambda;
          break;
        }
        case 'pulley':
          pulleyForce[owner.index] = -lambda;
          break;
        case 'contactN':
          contacts[owner.contact].normalForce = lambda;
          break;
        case 'contactT':
          contacts[owner.contact].frictionForce = lambda;
          break;
        case 'touch':
          touches[owner.touch].force = lambda;
          break;
      }
    }

    // ---- friction -------------------------------------------------------
    let again = false;
    contacts.forEach((contact, ci) => {
      const s = surfaceOf(prep, contact);
      if (!s) return;
      if (contact.mode === 'stuck') {
        const limit = s.muS * Math.abs(contact.normalForce);
        if (Math.abs(contact.frictionForce) <= limit + 1e-9) return;
        // The required static friction exceeds what the surface can supply, so
        // it breaks away and starts sliding in the direction it was being held.
        // Its tangential lock has to come out of the active set at the same
        // moment, or the next solve would hold it still after all.
        active = active.filter((r) => !(r.owner.kind === 'contactT' && r.owner.contact === ci));
        contact.mode = 'sliding';
        contact.vt = contact.frictionForce > 0 ? -prep.stickSpeed : prep.stickSpeed;
        again = true;
      } else if (contact.mode === 'sliding' && !sliding && s.muK > 0 && contact.normalForce > 0) {
        again = true;
      }
    });
    if (!again) break;
    sliding = true;
  }

  /* Heat from everything pressed or pulled together, once the forces are final.
   * The normal forces are here as well as friction: they do no work on anything
   * that is moving along its surface, and when a mass is settling onto one they
   * are what brings it to rest. Ropes likewise do none while they are taut, and
   * all of it in the moment they catch something. */
  for (const contact of contacts) {
    const s = surfaceOf(prep, contact);
    if (!s || contact.mode === 'none') continue;
    const vx = v[2 * contact.body];
    const vy = v[2 * contact.body + 1];
    heating -= contact.frictionForce * (vx * s.ux + vy * s.uy) + contact.normalForce * (vx * s.nx + vy * s.ny);
  }
  for (const touch of touches) heating -= touch.force * touch.opening;
  for (const row of active) {
    if (row.owner.kind === 'link' && row.unilateral !== 0) heating += linkForce[row.owner.index] * row.cdot;
    if (row.owner.kind === 'pulley') heating += pulleyForce[row.owner.index] * row.cdot;
  }

  return { a, linkForce, pulleyForce, contacts, touches, heating, supplying, absorbing, ok };
}

const surfaceOf = (prep: PreparedWorld, contact: Contact): PreparedSurface | undefined =>
  prep.surfaces.find((x) => x.index === contact.surface);

/** Stamps and solves the system for one set of rows and one set of forces. The
 * answer is accelerations then multipliers, in the caller's buffer. */
function solveRows(
  prep: PreparedWorld,
  solver: DenseSolver,
  scratch: Float64Array,
  force: Float64Array,
  active: Row[],
  soft: boolean,
): Float64Array | null {
  const n = prep.free.length;
  const dof = 2 * n;
  const m = active.length;
  const size = dof + m;
  solver.reset(size);
  const rhs = scratch.subarray(0, size);
  rhs.fill(0);

  // With some give in it, the system is solved in units of the lightest mass,
  // so that the give means the same for marbles and for railway trucks.
  const unit = soft ? prep.mass.reduce((least, m) => Math.min(least, m), Infinity) : 1;
  for (let i = 0; i < n; i++) {
    solver.set(size, 2 * i, 2 * i, prep.mass[i] / unit);
    solver.set(size, 2 * i + 1, 2 * i + 1, prep.mass[i] / unit);
    rhs[2 * i] = force[2 * i] / unit;
    rhs[2 * i + 1] = force[2 * i + 1] / unit;
  }
  for (let r = 0; r < m; r++) {
    const row = active[r];
    for (const e of row.entries) {
      solver.set(size, dof + r, 2 * e.i, e.jx);
      solver.set(size, dof + r, 2 * e.i + 1, e.jy);
      solver.set(size, 2 * e.i, dof + r, -e.jx);
      solver.set(size, 2 * e.i + 1, dof + r, -e.jy);
    }
    if (soft && row.owner.kind === 'contactT') solver.set(size, dof + r, dof + r, 1e-8);
    if (soft && row.owner.kind === 'touch') solver.set(size, dof + r, dof + r, 1e-10);
    rhs[dof + r] = -row.jdotv - 2 * ZETA * OMEGA * row.cdot - OMEGA * OMEGA * row.c;
  }
  if (!solver.solveInPlace(size, rhs)) return null;
  for (let r = 0; r < m; r++) rhs[dof + r] *= unit;
  return rhs;
}

// ------------------------------------------------------------------ projection

/**
 * Pulls positions and velocities back onto the constraint manifold.
 *
 * Without this a rod slowly changes length — a few parts in a million per
 * swing, which is invisible for a second and obvious after a minute, and which
 * quietly injects energy. Gauss–Newton on the constraint residual using the
 * mass-weighted pseudo-inverse restores it, and because the same Jacobian
 * works for the velocity-level residual, both are cleaned up together.
 */
function project(
  prep: PreparedWorld,
  q: Float64Array,
  v: Float64Array,
  solver: DenseSolver,
  scratch: Float64Array,
  state: RunState,
): void {
  const n = prep.free.length;
  const dof = 2 * n;

  for (let iter = 0; iter < 4; iter++) {
    const rows: Row[] = [];
    for (const l of prep.links) {
      if (l.kind === 'spring') continue;
      const ax = l.ai >= 0 ? q[2 * l.ai] : l.ax;
      const ay = l.ai >= 0 ? q[2 * l.ai + 1] : l.ay;
      const bx = l.bi >= 0 ? q[2 * l.bi] : l.bx;
      const by = l.bi >= 0 ? q[2 * l.bi + 1] : l.by;
      const dx = ax - bx;
      const dy = ay - by;
      const len = Math.hypot(dx, dy);
      const held = l.kind === 'rod' || state.taut[l.index] === 1;
      if (!held && len < l.length) continue;
      const entries: Row['entries'] = [];
      if (l.ai >= 0) entries.push({ i: l.ai, jx: dx / len, jy: dy / len });
      if (l.bi >= 0) entries.push({ i: l.bi, jx: -dx / len, jy: -dy / len });
      if (!entries.length) continue;
      rows.push({
        entries,
        c: len - l.length,
        cdot: 0,
        jdotv: 0,
        owner: { kind: 'link', index: l.index },
        unilateral: held ? 0 : -1,
      });
    }
    for (const p of prep.pulleys) {
      const ax = (p.ai >= 0 ? q[2 * p.ai] : p.ax) - p.px;
      const ay = (p.ai >= 0 ? q[2 * p.ai + 1] : p.ay) - p.py;
      const bx = (p.bi >= 0 ? q[2 * p.bi] : p.bx) - p.px;
      const by = (p.bi >= 0 ? q[2 * p.bi + 1] : p.by) - p.py;
      const ra = Math.hypot(ax, ay);
      const rb = Math.hypot(bx, by);
      if (ra < 1e-9 || rb < 1e-9) continue;
      const held = state.tautPulley[p.index] === 1;
      if (!held && ra + rb < p.length) continue;
      const entries: Row['entries'] = [];
      if (p.ai >= 0) entries.push({ i: p.ai, jx: ax / ra, jy: ay / ra });
      if (p.bi >= 0) entries.push({ i: p.bi, jx: bx / rb, jy: by / rb });
      if (!entries.length) continue;
      rows.push({
        entries,
        c: ra + rb - p.length,
        cdot: 0,
        jdotv: 0,
        owner: { kind: 'pulley', index: p.index },
        unilateral: held ? 0 : -1,
      });
    }

    const m = rows.length;
    if (m === 0) return;

    let worst = 0;
    for (const r of rows) worst = Math.max(worst, Math.abs(r.c));
    if (worst < 1e-14 && iter > 0) return;

    // Solve (J M⁻¹ Jᵀ) μ = C, then Δq = −M⁻¹ Jᵀ μ.
    solver.reset(m);
    const rhs = scratch.subarray(0, m);
    for (let r = 0; r < m; r++) {
      rhs[r] = rows[r].c;
      for (let s = 0; s < m; s++) {
        let sum = 0;
        for (const e1 of rows[r].entries) {
          for (const e2 of rows[s].entries) {
            if (e1.i !== e2.i) continue;
            sum += (e1.jx * e2.jx + e1.jy * e2.jy) / prep.mass[e1.i];
          }
        }
        solver.set(m, r, s, sum);
      }
    }
    if (!solver.solveInPlace(m, rhs)) return;
    for (let r = 0; r < m; r++) {
      for (const e of rows[r].entries) {
        q[2 * e.i] -= (e.jx * rhs[r]) / prep.mass[e.i];
        q[2 * e.i + 1] -= (e.jy * rhs[r]) / prep.mass[e.i];
      }
    }

    if (iter === 0) {
      /* Same system, velocity residual: Jv = 0 — but only for rows entitled to
       * enforce it.
       *
       * A rope sitting exactly at its length whose ends are moving *together*
       * is about to go slack, and projecting its velocity would erase that
       * motion: two masses thrown up at a pulley would be held rigidly at
       * arm's length rather than flying free until the rope caught them. A
       * unilateral row may only remove velocity that is stretching it, never
       * velocity that is releasing it. */
      const active = rows.filter((row) => {
        if (row.unilateral === 0) return true;
        let jv = 0;
        for (const e of row.entries) jv += e.jx * v[2 * e.i] + e.jy * v[2 * e.i + 1];
        return jv > 0;
      });
      const mv = active.length;
      if (mv > 0) {
        solver.reset(mv);
        const vrhs = scratch.subarray(dof, dof + mv);
        for (let r = 0; r < mv; r++) {
          let jv = 0;
          for (const e of active[r].entries) jv += e.jx * v[2 * e.i] + e.jy * v[2 * e.i + 1];
          vrhs[r] = jv;
          for (let s = 0; s < mv; s++) {
            let sum = 0;
            for (const e1 of active[r].entries) {
              for (const e2 of active[s].entries) {
                if (e1.i !== e2.i) continue;
                sum += (e1.jx * e2.jx + e1.jy * e2.jy) / prep.mass[e1.i];
              }
            }
            solver.set(mv, r, s, sum);
          }
        }
        if (solver.solveInPlace(mv, vrhs)) {
          for (let r = 0; r < mv; r++) {
            for (const e of active[r].entries) {
              v[2 * e.i] -= (e.jx * vrhs[r]) / prep.mass[e.i];
              v[2 * e.i + 1] -= (e.jy * vrhs[r]) / prep.mass[e.i];
            }
          }
        }
      }
    }
  }
}

// ------------------------------------------------------------------ collisions

/** One impact, kept so the run can be asked "what were they doing just before?" */
export interface Impact {
  t: number;
  /** Free-list indices. `j` is −1 for an impact with a surface. */
  i: number;
  j: number;
  /** Velocities of i then j, as [vx, vy, vx, vy]. */
  before: [number, number, number, number];
  after: [number, number, number, number];
}

/**
 * How long before the end of the step two things first touched.
 *
 * `clearance(τ)` is the gap τ seconds earlier. It is negative now and was not
 * at the start of the step, so the crossing is bracketed and bisection cannot
 * miss it. If they overlapped at the start as well there is no crossing to
 * find, and zero means "deal with it here and now".
 */
function sinceTouching(clearance: (tau: number) => number, dt: number): number {
  if (clearance(dt) < 0) return 0;
  let late = 0;
  let early = dt;
  for (let k = 0; k < 40; k++) {
    const middle = 0.5 * (late + early);
    if (clearance(middle) < 0) late = middle;
    else early = middle;
  }
  return 0.5 * (late + early);
}

/**
 * Impulsive response for a body that arrives at a surface with real speed.
 *
 * Resting contact is handled by the constraint solver; this deals with the
 * other case, where treating the arrival as a constraint would mean absorbing
 * an unbounded acceleration in one step. The threshold between the two is
 * deliberately low, so a bouncing ball settles into resting contact rather
 * than jittering forever on ever-smaller bounces.
 *
 * By the end of a step the body is already a little way in. It is taken back
 * to the moment it touched, given its impulse there, and moved on again for the
 * rest of the step. Lifting it straight out instead looks the same and is not:
 * it hands the ball the height back without charging for it, a few hundredths
 * of a joule each time, and a ball that should lose nothing slowly climbs.
 */
function resolveCollisions(
  prep: PreparedWorld,
  q: Float64Array,
  v: Float64Array,
  acc: Float64Array,
  dt: number,
  state: RunState,
  impacts: Impact[],
): void {
  const sides = prep.surfaces.length;
  for (let i = 0; i < prep.free.length; i++) {
    for (let si = 0; si < sides; si++) {
      if (!state.onTop[i * sides + si]) continue;
      const s = prep.surfaces[si];
      const rx = q[2 * i] - s.x0;
      const ry = q[2 * i + 1] - s.y0;
      const along = rx * s.ux + ry * s.uy;
      if (along < 0 || along > s.len) continue;
      const gap = rx * s.nx + ry * s.ny - prep.radius[i];
      if (gap >= 0) continue;
      const vn = v[2 * i] * s.nx + v[2 * i + 1] * s.ny;
      const vt = v[2 * i] * s.ux + v[2 * i + 1] * s.uy;
      const an = acc[2 * i] * s.nx + acc[2 * i + 1] * s.ny;
      const at = acc[2 * i] * s.ux + acc[2 * i + 1] * s.uy;

      const fast = vn < -IMPACT_SPEED;
      const tau = fast ? sinceTouching((x) => gap - vn * x + 0.5 * an * x * x, dt) : 0;
      const hit = vn - an * tau;
      const slip = vt - at * tau;
      const rebound = hit < 0 ? -s.restitution * hit : hit;
      // Coulomb's law applies to the impulse just as it does to the force: the
      // tangential impulse cannot exceed μ times the normal one, and it can
      // never reverse the tangential motion, only stop it.
      const maxTangential = s.muK * Math.abs(rebound - hit);
      const slid = hit < 0 ? slip - Math.sign(slip) * Math.min(Math.abs(slip), maxTangential) : slip;

      // On again to the end of the step. What does not clear the surface in
      // that time is resting on it.
      let newGap = tau > 0 ? rebound * tau + 0.5 * an * tau * tau : 0;
      let newVn = tau > 0 ? rebound + an * tau : rebound;
      if (newGap <= 0) {
        newGap = 0;
        if (tau > 0) newVn = Math.max(newVn, 0);
      }
      const newVt = slid + at * tau;
      const shift = (slid - slip) * tau;
      q[2 * i] += (newGap - gap) * s.nx + shift * s.ux;
      q[2 * i + 1] += (newGap - gap) * s.ny + shift * s.uy;
      v[2 * i] = newVn * s.nx + newVt * s.ux;
      v[2 * i + 1] = newVn * s.ny + newVt * s.uy;
      if (fast) {
        impacts.push({
          t: state.t + dt - tau,
          i,
          j: -1,
          before: [hit * s.nx + slip * s.ux, hit * s.ny + slip * s.uy, 0, 0],
          after: [rebound * s.nx + slid * s.ux, rebound * s.ny + slid * s.uy, 0, 0],
        });
      }
    }
  }
}

/**
 * Masses hitting each other.
 *
 * Each pair is taken back to the moment it touched and given equal and opposite
 * impulses along the line of centres, sized so that the speed of separation is
 * e times the speed of approach. Equal and opposite is not something to check
 * afterwards: the same number is subtracted from one and added to the other, so
 * momentum is conserved to the last bit whatever e is.
 *
 * Pairs are dealt with one after another, and round again until none are
 * closing. That order is what carries a blow along a row of touching balls and
 * sends only the last one off.
 */
function resolvePairs(
  prep: PreparedWorld,
  q: Float64Array,
  v: Float64Array,
  acc: Float64Array,
  dt: number,
  state: RunState,
  impacts: Impact[],
): void {
  for (let round = 0; round < 60; round++) {
    let any = false;
    for (const [i, j] of prep.pairs) {
      const reach = prep.radius[i] + prep.radius[j];
      const dx = q[2 * j] - q[2 * i];
      const dy = q[2 * j + 1] - q[2 * i + 1];
      if (Math.abs(dx) > reach + 1e-6 || Math.abs(dy) > reach + 1e-6) continue;
      const gapNow = Math.hypot(dx, dy) - reach;
      if (gapNow > 1e-6) continue;
      const wi = 1 / prep.mass[i];
      const wj = 1 / prep.mass[j];
      const rvx = v[2 * j] - v[2 * i];
      const rvy = v[2 * j + 1] - v[2 * i + 1];
      const rax = acc[2 * j] - acc[2 * i];
      const ray = acc[2 * j + 1] - acc[2 * i + 1];

      const closingNow = -(rvx * dx + rvy * dy) / (gapNow + reach || 1);
      if (closingNow <= 1e-9) {
        // Not closing; if they overlap they are only eased apart.
        if (gapNow < -1e-9) part(q, i, j, dx, dy, gapNow, wi, wj);
        continue;
      }
      any = true;
      const fast = closingNow > TOUCH_SPEED;
      const tau =
        fast && gapNow < 0
          ? sinceTouching(
              (x) => Math.hypot(dx - rvx * x + 0.5 * rax * x * x, dy - rvy * x + 0.5 * ray * x * x) - reach,
              dt,
            )
          : 0;

      const cx = dx - rvx * tau + 0.5 * rax * tau * tau;
      const cy = dy - rvy * tau + 0.5 * ray * tau * tau;
      const d = Math.hypot(cx, cy) || 1;
      const nx = cx / d;
      const ny = cy / d;
      const before: Impact['before'] = [
        v[2 * i] - acc[2 * i] * tau,
        v[2 * i + 1] - acc[2 * i + 1] * tau,
        v[2 * j] - acc[2 * j] * tau,
        v[2 * j + 1] - acc[2 * j + 1] * tau,
      ];
      const approach = (before[0] - before[2]) * nx + (before[1] - before[3]) * ny;
      if (approach <= 0) continue;
      const impulse = ((1 + (fast ? prep.bounce : 0)) * approach) / (wi + wj);
      const dvi = -impulse * wi;
      const dvj = impulse * wj;
      v[2 * i] += dvi * nx;
      v[2 * i + 1] += dvi * ny;
      v[2 * j] += dvj * nx;
      v[2 * j + 1] += dvj * ny;
      q[2 * i] += dvi * nx * tau;
      q[2 * i + 1] += dvi * ny * tau;
      q[2 * j] += dvj * nx * tau;
      q[2 * j + 1] += dvj * ny * tau;
      const ex = q[2 * j] - q[2 * i];
      const ey = q[2 * j + 1] - q[2 * i + 1];
      const left = Math.hypot(ex, ey) - reach;
      if (left < -1e-12) part(q, i, j, ex, ey, left, wi, wj);
      if (fast) {
        impacts.push({
          t: state.t + dt - tau,
          i,
          j,
          before,
          after: [before[0] + dvi * nx, before[1] + dvi * ny, before[2] + dvj * nx, before[3] + dvj * ny],
        });
      }
    }
    if (!any) return;
  }
}

/** Slides two overlapping masses apart, the lighter one further, so that their
 * centre of mass stays where it was. */
function part(
  q: Float64Array,
  i: number,
  j: number,
  dx: number,
  dy: number,
  gap: number,
  wi: number,
  wj: number,
): void {
  const d = Math.hypot(dx, dy);
  const nx = d > 1e-12 ? dx / d : 1;
  const ny = d > 1e-12 ? dy / d : 0;
  const each = gap / (wi + wj);
  q[2 * i] += each * wi * nx;
  q[2 * i + 1] += each * wi * ny;
  q[2 * j] -= each * wj * nx;
  q[2 * j + 1] -= each * wj * ny;
}

// ------------------------------------------------------------------ stepping

export interface StepScratch {
  solver: DenseSolver;
  work: Float64Array;
  k1: Float64Array;
  k2: Float64Array;
  k3: Float64Array;
  k4: Float64Array;
  qt: Float64Array;
  vt: Float64Array;
  /** Average acceleration over the step, for finding when an impact happened. */
  acc: Float64Array;
  shares: Float64Array;
}

export function makeScratch(prep: PreparedWorld): StepScratch {
  const dof = 2 * prep.free.length;
  // Worst case: every rod, every pulley, one normal and one tangential row per
  // body, and every pair of masses touching. Discs in a plane cannot all touch
  // each other, so three a body is already more than there can be. Sized once
  // so no solve ever allocates.
  const touching = Math.min(prep.pairs.length, 3 * prep.free.length);
  const maxRows = prep.links.length + prep.pulleys.length + 2 * prep.free.length + touching;
  return {
    solver: new DenseSolver(dof + maxRows + 1),
    work: new Float64Array(2 * (dof + maxRows + 1)),
    k1: new Float64Array(dof),
    k2: new Float64Array(dof),
    k3: new Float64Array(dof),
    k4: new Float64Array(dof),
    qt: new Float64Array(dof),
    vt: new Float64Array(dof),
    acc: new Float64Array(dof),
    shares: new Float64Array(prep.pushes.length),
  };
}

/**
 * One RK4 step, followed by collision response and projection.
 *
 * RK4 rather than a symplectic scheme because the constraint solve makes the
 * system non-separable anyway, so the usual energy argument for leapfrog does
 * not apply; fourth-order accuracy buys a much better period than any cheap
 * second-order method at the step sizes involved, and the pendulum period is
 * the headline number a student will check.
 */
export function step(
  prep: PreparedWorld,
  q: Float64Array,
  v: Float64Array,
  dt: number,
  scratch: StepScratch,
  state: RunState,
  impacts: Impact[],
): Derivatives {
  const dof = q.length;
  const { solver, work, k1, k2, k3, k4, qt, vt, acc, shares } = scratch;
  const t = state.t;
  const half = t + 0.5 * dt;

  const start = prep.world.chemical ?? 0;
  const left = start > 0 ? start - state.supplied : Infinity;
  prep.pushes.forEach((p, pi) => {
    shares[pi] = left > 1e-9 * start ? pushShare(p, t, dt) : 0;
  });
  let d1 = evaluate(prep, q, v, solver, work, state, t, shares);
  if (Number.isFinite(left) && d1.supplying * dt > left && left > 0) {
    // The last of it, spread over this step rather than overdrawn.
    const share = left / (d1.supplying * dt);
    for (let pi = 0; pi < shares.length; pi++) shares[pi] *= share;
    d1 = evaluate(prep, q, v, solver, work, state, t, shares);
  }
  k1.set(d1.a);
  if (!d1.ok) return d1;

  for (let i = 0; i < dof; i++) {
    qt[i] = q[i] + 0.5 * dt * v[i];
    vt[i] = v[i] + 0.5 * dt * k1[i];
  }
  const d2 = evaluate(prep, qt, vt, solver, work, state, half, shares);
  k2.set(d2.a);

  for (let i = 0; i < dof; i++) {
    qt[i] = q[i] + 0.5 * dt * (v[i] + 0.5 * dt * k1[i]);
    vt[i] = v[i] + 0.5 * dt * k2[i];
  }
  const d3 = evaluate(prep, qt, vt, solver, work, state, half, shares);
  k3.set(d3.a);

  for (let i = 0; i < dof; i++) {
    qt[i] = q[i] + dt * (v[i] + 0.5 * dt * k2[i]);
    vt[i] = v[i] + dt * k3[i];
  }
  const d4 = evaluate(prep, qt, vt, solver, work, state, t + dt, shares);
  k4.set(d4.a);

  for (let i = 0; i < dof; i++) {
    const dv = (dt / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
    const va = v[i];
    q[i] += dt * (va + (dt / 6) * (k1[i] + k2[i] + k3[i]));
    v[i] += dv;
    acc[i] = dv / dt;
  }

  // The energy accounts are integrated with the same weights as the motion, so
  // they are as good as it is.
  const mean = (a: number, b: number, c: number, d: number) => (dt / 6) * (a + 2 * b + 2 * c + d);
  state.heat += mean(d1.heating, d2.heating, d3.heating, d4.heating);
  state.supplied += mean(d1.supplying, d2.supplying, d3.supplying, d4.supplying);
  state.absorbed += mean(d1.absorbing, d2.absorbing, d3.absorbing, d4.absorbing);
  settleSprings(prep, q, state, true);

  // An impact, or a rope snapping taut, takes energy out of the motion all at
  // once. What goes missing across this block is what it turned into heat.
  const had = kineticEnergy(prep, v) + potentialEnergy(prep, q, state);
  resolveCollisions(prep, q, v, acc, dt, state, impacts);
  if (prep.pairs.length) resolvePairs(prep, q, v, acc, dt, state, impacts);
  noteTaut(prep, q, v, d4, state);
  project(prep, q, v, solver, work, state);
  settleSprings(prep, q, state, false);
  state.heat += had - kineticEnergy(prep, v) - potentialEnergy(prep, q, state);
  noteSides(prep, q, state);
  state.t = t + dt;

  // Report the state the caller has arrived at, not the one it left.
  const arrived = evaluate(prep, q, v, solver, work, state, state.t, null);
  noteTaut(prep, q, v, arrived, state);
  return arrived;
}

/** Notes which ropes are pulling and staying at full length. A rope whose ends
 * are really coming together is let go, however hard it was pulling before. */
function noteTaut(prep: PreparedWorld, q: Float64Array, v: Float64Array, d: Derivatives, state: RunState): void {
  const staying = 1e-4; // m/s
  const near = 1e-5; // m
  const at = (idx: number, x: number, y: number): [number, number, number, number] =>
    idx >= 0 ? [q[2 * idx], q[2 * idx + 1], v[2 * idx], v[2 * idx + 1]] : [x, y, 0, 0];
  for (const l of prep.links) {
    if (l.kind !== 'rope') continue;
    const [ax, ay, avx, avy] = at(l.ai, l.ax, l.ay);
    const [bx, by, bvx, bvy] = at(l.bi, l.bx, l.by);
    const len = Math.hypot(ax - bx, ay - by) || 1;
    const rate = ((avx - bvx) * (ax - bx) + (avy - bvy) * (ay - by)) / len;
    state.taut[l.index] = d.linkForce[l.index] > 0 && len > l.length - near && rate > -staying ? 1 : 0;
  }
  for (const p of prep.pulleys) {
    const [ax, ay, avx, avy] = at(p.ai, p.ax, p.ay);
    const [bx, by, bvx, bvy] = at(p.bi, p.bx, p.by);
    const ra = Math.hypot(ax - p.px, ay - p.py) || 1;
    const rb = Math.hypot(bx - p.px, by - p.py) || 1;
    const rate = (avx * (ax - p.px) + avy * (ay - p.py)) / ra + (bvx * (bx - p.px) + bvy * (by - p.py)) / rb;
    state.tautPulley[p.index] = d.pulleyForce[p.index] > 0 && ra + rb > p.length - near && rate > -staying ? 1 : 0;
  }
}

/** Moves each spring's furthest stretch on, and counts what that cost. */
function settleSprings(prep: PreparedWorld, q: Float64Array, state: RunState, count: boolean): void {
  for (const l of prep.links) {
    if (l.kind !== 'spring' || !Number.isFinite(l.limit)) continue;
    const extension = linkExtension(l, q);
    const reach = state.reach[l.index];
    if (extension <= reach) continue;
    state.reach[l.index] = extension;
    if (count) state.heat += springLoss(l, extension) - springLoss(l, reach);
  }
}

/**
 * Chooses an integration step small enough for the stiffest thing in the
 * scene. A spring with a high stiffness and a light mass oscillates fast
 * whether or not the user notices, and an integrator that steps over that
 * period does not merely lose accuracy — it goes unstable and the sandbox
 * explodes, which looks like a bug in the app rather than a step-size problem.
 */
export function suggestedStep(prep: PreparedWorld): number {
  let dt = 1 / 240;
  for (const l of prep.links) {
    if (l.kind !== 'spring' || l.stiffness <= 0) continue;
    let m = Infinity;
    if (l.ai >= 0) m = Math.min(m, prep.mass[l.ai]);
    if (l.bi >= 0) m = Math.min(m, prep.mass[l.bi]);
    if (!Number.isFinite(m)) continue;
    const period = 2 * Math.PI * Math.sqrt(m / l.stiffness);
    dt = Math.min(dt, period / 40);
  }
  // A push that repeats is a clock of its own, and drag on something light is a
  // brake of its own; a step has to be short against both.
  for (const p of prep.pushes) {
    if (p.shape === 'repeat' && p.frequency > 0) dt = Math.min(dt, 1 / (40 * p.frequency));
  }
  const { world } = prep;
  if (world.dragMode !== 'none') {
    const b = Math.max(world.dragCoefficient, typeof world.dragChangeAt === 'number' ? (world.dragLater ?? 0) : 0);
    const push = prep.pushes.reduce((sum, p) => sum + Math.abs(p.size), 0);
    for (let i = 0; i < prep.free.length; i++) {
      const m = prep.mass[i];
      const first = world.dragCoefficient;
      // Quadratic drag bites in proportion to speed, and the greatest speed to
      // allow for is the faster of how it starts and how fast it could fall.
      const fastest = Math.max(
        Math.hypot(prep.v0[2 * i], prep.v0[2 * i + 1]),
        first > 0 ? Math.sqrt((m * world.gravity + push) / first) : 0,
      );
      const rate = world.dragMode === 'linear' ? b / m : (2 * b * fastest) / m;
      if (rate > 0) dt = Math.min(dt, 0.5 / rate);
    }
  }
  // Rods behave like very stiff springs; their timescale is the pendulum one.
  for (const l of prep.links) {
    if (l.kind === 'spring') continue;
    if (prep.world.gravity > 0) dt = Math.min(dt, Math.sqrt(l.length / prep.world.gravity) / 40);
  }
  return Math.max(1e-5, dt);
}

// ------------------------------------------------------------------ trajectory

export interface MechTrajectory {
  prep: PreparedWorld;
  dt: number;
  /** Number of samples stored. */
  count: number;
  time: Float64Array;
  pos: Float64Array;
  vel: Float64Array;
  acc: Float64Array;
  linkForce: Float64Array;
  pulleyForce: Float64Array;
  normalForce: Float64Array;
  frictionForce: Float64Array;
  contactSurface: Int32Array;
  kinetic: Float64Array;
  /** Gravitational and elastic together; `elastic` is that part of it. */
  potential: Float64Array;
  elastic: Float64Array;
  heat: Float64Array;
  supplied: Float64Array;
  absorbed: Float64Array;
  /** How far each link has been stretched for good. */
  permanent: Float64Array;
  /** Masses pressing on each other. Most samples have none, so they are kept as
   * one long list, with sample k's running from touchFrom[k] to touchFrom[k+1]. */
  touchFrom: number[];
  touches: { i: number; j: number; nx: number; ny: number; force: number }[];
  impacts: Impact[];
  state: RunState;
  /** Set when the solve failed; the trajectory stops growing at that point. */
  failed: boolean;
  scratch: StepScratch;
  /** Live state, one step past the last stored sample. */
  q: Float64Array;
  v: Float64Array;
}

const MAX_SAMPLES = 40000;

export function createTrajectory(prep: PreparedWorld, dt = suggestedStep(prep)): MechTrajectory {
  const n = prep.free.length;
  const cap = 1024;
  // See the note on `stickSpeed`: the threshold has to be reachable in one
  // step of kinetic friction, or a decelerating block never comes to rest.
  let muMax = 0;
  for (const s of prep.surfaces) muMax = Math.max(muMax, s.muS, s.muK);
  let pressing = Math.max(prep.world.gravity, 1);
  for (const p of prep.pushes) pressing = Math.max(pressing, prep.world.gravity + Math.abs(p.size) / prep.mass[p.i]);
  prep.stickSpeed = Math.max(1e-4, 3 * muMax * pressing * dt);
  const traj: MechTrajectory = {
    prep,
    dt,
    count: 0,
    time: new Float64Array(cap),
    pos: new Float64Array(cap * 2 * n),
    vel: new Float64Array(cap * 2 * n),
    acc: new Float64Array(cap * 2 * n),
    linkForce: new Float64Array(cap * prep.world.links.length),
    pulleyForce: new Float64Array(cap * prep.world.pulleys.length),
    normalForce: new Float64Array(cap * n),
    frictionForce: new Float64Array(cap * n),
    contactSurface: new Int32Array(cap * n),
    kinetic: new Float64Array(cap),
    potential: new Float64Array(cap),
    elastic: new Float64Array(cap),
    heat: new Float64Array(cap),
    supplied: new Float64Array(cap),
    absorbed: new Float64Array(cap),
    permanent: new Float64Array(cap * prep.world.links.length),
    touchFrom: [0],
    touches: [],
    impacts: [],
    state: startState(prep),
    failed: prep.problems.length > 0,
    scratch: makeScratch(prep),
    q: Float64Array.from(prep.q0),
    v: Float64Array.from(prep.v0),
  };
  if (!traj.failed) {
    project(prep, traj.q, traj.v, traj.scratch.solver, traj.scratch.work, traj.state);
    // A spring built already past its limit was stretched before the clock
    // started, so what that cost is not part of this run's accounts.
    settleSprings(prep, traj.q, traj.state, false);
    const d = evaluate(prep, traj.q, traj.v, traj.scratch.solver, traj.scratch.work, traj.state, 0, null);
    noteTaut(prep, traj.q, traj.v, d, traj.state);
    push(traj, 0, d);
  }
  return traj;
}

function grow(traj: MechTrajectory): void {
  const n = traj.prep.free.length;
  const cap = traj.time.length * 2;
  const nl = traj.prep.world.links.length;
  const np = traj.prep.world.pulleys.length;
  const copy = <T extends Float64Array | Int32Array>(old: T, stride: number, make: (n: number) => T): T => {
    const next = make(cap * stride);
    next.set(old.subarray(0, traj.count * stride));
    return next;
  };
  traj.time = copy(traj.time, 1, (m) => new Float64Array(m));
  traj.pos = copy(traj.pos, 2 * n, (m) => new Float64Array(m));
  traj.vel = copy(traj.vel, 2 * n, (m) => new Float64Array(m));
  traj.acc = copy(traj.acc, 2 * n, (m) => new Float64Array(m));
  traj.linkForce = copy(traj.linkForce, nl, (m) => new Float64Array(m));
  traj.pulleyForce = copy(traj.pulleyForce, np, (m) => new Float64Array(m));
  traj.normalForce = copy(traj.normalForce, n, (m) => new Float64Array(m));
  traj.frictionForce = copy(traj.frictionForce, n, (m) => new Float64Array(m));
  traj.contactSurface = copy(traj.contactSurface, n, (m) => new Int32Array(m));
  traj.kinetic = copy(traj.kinetic, 1, (m) => new Float64Array(m));
  traj.potential = copy(traj.potential, 1, (m) => new Float64Array(m));
  traj.elastic = copy(traj.elastic, 1, (m) => new Float64Array(m));
  traj.heat = copy(traj.heat, 1, (m) => new Float64Array(m));
  traj.supplied = copy(traj.supplied, 1, (m) => new Float64Array(m));
  traj.absorbed = copy(traj.absorbed, 1, (m) => new Float64Array(m));
  traj.permanent = copy(traj.permanent, nl, (m) => new Float64Array(m));
}

function push(traj: MechTrajectory, t: number, d: Derivatives): void {
  if (traj.count >= traj.time.length) grow(traj);
  const n = traj.prep.free.length;
  const nl = traj.prep.world.links.length;
  const np = traj.prep.world.pulleys.length;
  const k = traj.count;
  traj.time[k] = t;
  traj.pos.set(traj.q, k * 2 * n);
  traj.vel.set(traj.v, k * 2 * n);
  traj.acc.set(d.a, k * 2 * n);
  if (nl) traj.linkForce.set(d.linkForce, k * nl);
  if (np) traj.pulleyForce.set(d.pulleyForce, k * np);
  for (let i = 0; i < n; i++) {
    traj.normalForce[k * n + i] = 0;
    traj.frictionForce[k * n + i] = 0;
    traj.contactSurface[k * n + i] = -1;
  }
  for (const c of d.contacts) {
    if (c.mode === 'none') continue;
    traj.normalForce[k * n + c.body] = c.normalForce;
    traj.frictionForce[k * n + c.body] = c.frictionForce;
    traj.contactSurface[k * n + c.body] = c.surface;
  }
  traj.kinetic[k] = kineticEnergy(traj.prep, traj.v);
  traj.potential[k] = potentialEnergy(traj.prep, traj.q, traj.state);
  traj.elastic[k] = elasticEnergy(traj.prep, traj.q, traj.state);
  traj.heat[k] = traj.state.heat;
  traj.supplied[k] = traj.state.supplied;
  traj.absorbed[k] = traj.state.absorbed;
  for (const l of traj.prep.links) {
    if (l.kind === 'spring') traj.permanent[k * nl + l.index] = permanentStretch(l, traj.state.reach[l.index]);
  }
  for (const touch of d.touches) {
    if (touch.force > 0) traj.touches.push({ i: touch.i, j: touch.j, nx: touch.nx, ny: touch.ny, force: touch.force });
  }
  traj.touchFrom[k + 1] = traj.touches.length;
  traj.count = k + 1;
}

export function kineticEnergy(prep: PreparedWorld, v: Float64Array): number {
  let sum = 0;
  for (let i = 0; i < prep.free.length; i++) {
    sum += 0.5 * prep.mass[i] * (v[2 * i] * v[2 * i] + v[2 * i + 1] * v[2 * i + 1]);
  }
  return sum;
}

export function elasticEnergy(prep: PreparedWorld, q: Float64Array, state: RunState): number {
  let sum = 0;
  for (const l of prep.links) {
    if (l.kind === 'spring') sum += springStore(l, linkExtension(l, q), state.reach[l.index]);
  }
  return sum;
}

/** Gravitational, from the height the scene calls zero, and elastic. */
export function potentialEnergy(prep: PreparedWorld, q: Float64Array, state: RunState): number {
  const zero = prep.world.datum ?? 0;
  let sum = elasticEnergy(prep, q, state);
  for (let i = 0; i < prep.free.length; i++) sum += prep.mass[i] * prep.world.gravity * (q[2 * i + 1] - zero);
  return sum;
}

/**
 * Extends the trajectory to at least `until` seconds, doing at most `budget`
 * steps so a long timeline cannot freeze the window. Returns true when it has
 * reached the requested time.
 */
export function advance(traj: MechTrajectory, until: number, budget = 4000): boolean {
  if (traj.failed) return true;
  let done = 0;
  while (traj.count > 0 && traj.time[traj.count - 1] < until - 1e-12) {
    if (done >= budget) return false;
    if (traj.count >= MAX_SAMPLES) return true;
    const t = traj.count * traj.dt;

    /* A mass that has been hauled all the way up to the pulley is past the end
     * of what this model describes: the rope run has no length left, its
     * direction is undefined, and the constraint's Jacobian degenerates. Left
     * alone the mass sails straight through the peg and out the other side,
     * which looks like a physics engine having a seizure. Stopping and saying
     * so is both honest and more useful — the fix is always to start the
     * masses further apart or shorten the run.
     */
    for (const p of traj.prep.pulleys) {
      const radius = traj.prep.world.pulleys[p.index].radius;
      const ra = p.ai >= 0 ? Math.hypot(traj.q[2 * p.ai] - p.px, traj.q[2 * p.ai + 1] - p.py) : Infinity;
      const rb = p.bi >= 0 ? Math.hypot(traj.q[2 * p.bi] - p.px, traj.q[2 * p.bi + 1] - p.py) : Infinity;
      if (Math.min(ra, rb) > Math.max(radius, 1e-3)) continue;
      traj.failed = true;
      traj.prep.problems.push(
        `${traj.prep.world.pulleys[p.index].label || 'A mass'} has reached the pulley, so the run stops here. Start the masses further from it, or give the rope more length.`,
      );
      return true;
    }

    // The clock is a count of steps rather than a running sum, so that a push
    // due to stop at two seconds is not kept waiting by a rounding error.
    traj.state.t = (traj.count - 1) * traj.dt;
    const d = step(traj.prep, traj.q, traj.v, traj.dt, traj.scratch, traj.state, traj.impacts);
    if (!d.ok) {
      traj.failed = true;
      traj.prep.problems.push(
        'The forces could not be worked out — two rigid links may be fighting each other, a rod may be duplicated, or masses may be jammed together.',
      );
      return true;
    }
    push(traj, t, d);
    done++;
  }
  return true;
}

/** The sample index nearest a given time, clamped to what has been computed. */
export function sampleAt(traj: MechTrajectory, t: number): number {
  if (traj.count === 0) return 0;
  const k = Math.round(t / traj.dt);
  return Math.min(traj.count - 1, Math.max(0, k));
}

// ------------------------------------------------------------------ measurements

/** Where the energy is at one stored sample, in joules. */
export interface Stores {
  kinetic: number;
  /** Measured from the height the scene calls zero, so it can be negative. */
  gravitational: number;
  elastic: number;
  thermal: number;
  /** What the pushers have left, or `null` when it is not being counted. */
  chemical: number | null;
  /** Everything above, added up. Level throughout when the chemical store is
   * counted; otherwise it rises by exactly the work the pushes have done. */
  total: number;
  /** Net work done by the pushes since the start. */
  work: number;
}

export function storesAt(traj: MechTrajectory, k: number): Stores {
  const start = traj.prep.world.chemical ?? 0;
  const counted = start > 0;
  const kinetic = traj.kinetic[k];
  const elastic = traj.elastic[k];
  const gravitational = traj.potential[k] - elastic;
  // Energy a push takes back out of the motion does not refill a chemical
  // store. It warms whoever is doing the pushing.
  const thermal = traj.heat[k] + (counted ? traj.absorbed[k] : 0);
  const chemical = counted ? Math.max(0, start - traj.supplied[k]) : null;
  return {
    kinetic,
    gravitational,
    elastic,
    thermal,
    chemical,
    total: kinetic + gravitational + elastic + thermal + (chemical ?? 0),
    work: traj.supplied[k] - traj.absorbed[k],
  };
}

export type MeasurementKind =
  | 'x'
  | 'y'
  | 'vx'
  | 'vy'
  | 'speed'
  | 'momentum'
  | 'angle'
  | 'angularVelocity'
  | 'extension'
  | 'force'
  | 'normal'
  | 'friction'
  | 'kinetic'
  | 'potential'
  | 'total'
  | 'px'
  | 'py'
  | 'ax'
  | 'ay'
  | 'fx'
  | 'fy'
  | 'resultant'
  | 'drag'
  | 'push'
  | 'contact'
  | 'permanent'
  | 'gravitational'
  | 'elastic'
  | 'thermal'
  | 'chemical'
  | 'work'
  | 'stores'
  | 'totalPx'
  | 'totalPy';

export interface Measurement {
  id: string;
  kind: MeasurementKind;
  /** Body id, link id or pulley id, depending on the kind. */
  target: string;
  colour: string;
  visible: boolean;
}

export interface MeasurementInfo {
  label: string;
  unit: string;
  /** Which kind of scene object this measurement attaches to. */
  scope: 'body' | 'link' | 'world';
}

export const MEASUREMENT_INFO: Record<MeasurementKind, MeasurementInfo> = {
  x: { label: 'Horizontal position', unit: 'm', scope: 'body' },
  y: { label: 'Height', unit: 'm', scope: 'body' },
  vx: { label: 'Horizontal velocity', unit: 'm/s', scope: 'body' },
  vy: { label: 'Vertical velocity', unit: 'm/s', scope: 'body' },
  speed: { label: 'Speed', unit: 'm/s', scope: 'body' },
  ax: { label: 'Horizontal acceleration', unit: 'm/s²', scope: 'body' },
  ay: { label: 'Vertical acceleration', unit: 'm/s²', scope: 'body' },
  momentum: { label: 'Size of momentum', unit: 'kg·m/s', scope: 'body' },
  px: { label: 'Momentum to the right', unit: 'kg·m/s', scope: 'body' },
  py: { label: 'Momentum upwards', unit: 'kg·m/s', scope: 'body' },
  totalPx: { label: 'Total momentum to the right', unit: 'kg·m/s', scope: 'world' },
  totalPy: { label: 'Total momentum upwards', unit: 'kg·m/s', scope: 'world' },
  angle: { label: 'Angle from vertical', unit: '°', scope: 'link' },
  angularVelocity: { label: 'Angular velocity', unit: '°/s', scope: 'link' },
  extension: { label: 'Extension', unit: 'm', scope: 'link' },
  permanent: { label: 'Permanent extension', unit: 'm', scope: 'link' },
  force: { label: 'Tension / spring force', unit: 'N', scope: 'link' },
  normal: { label: 'Normal contact force', unit: 'N', scope: 'body' },
  friction: { label: 'Friction force', unit: 'N', scope: 'body' },
  drag: { label: 'Drag', unit: 'N', scope: 'body' },
  push: { label: 'Push', unit: 'N', scope: 'body' },
  contact: { label: 'Force from another mass', unit: 'N', scope: 'body' },
  resultant: { label: 'Size of resultant force', unit: 'N', scope: 'body' },
  fx: { label: 'Resultant force to the right', unit: 'N', scope: 'body' },
  fy: { label: 'Resultant force upwards', unit: 'N', scope: 'body' },
  kinetic: { label: 'Kinetic energy', unit: 'J', scope: 'world' },
  gravitational: { label: 'Gravitational energy', unit: 'J', scope: 'world' },
  elastic: { label: 'Elastic energy', unit: 'J', scope: 'world' },
  thermal: { label: 'Thermal energy', unit: 'J', scope: 'world' },
  chemical: { label: 'Chemical energy', unit: 'J', scope: 'world' },
  potential: { label: 'Gravitational + elastic energy', unit: 'J', scope: 'world' },
  total: { label: 'Kinetic + potential energy', unit: 'J', scope: 'world' },
  stores: { label: 'Energy in all the stores', unit: 'J', scope: 'world' },
  work: { label: 'Work done by pushes', unit: 'J', scope: 'world' },
};

/** The pushes on one mass at time t. One push on its own keeps its sign, so a
 * push that goes back and forth reads that way; several are added as vectors. */
function pushOnBody(traj: MechTrajectory, i: number, k: number): number {
  const mine = traj.prep.pushes.filter((p) => p.i === i);
  if (!mine.length || chemicalSpent(traj.prep.world, traj.supplied[k])) return 0;
  const t = traj.time[k];
  if (mine.length === 1) return pushAt(mine[0], t);
  let fx = 0;
  let fy = 0;
  for (const p of mine) {
    fx += pushAt(p, t) * p.ux;
    fy += pushAt(p, t) * p.uy;
  }
  return Math.hypot(fx, fy);
}

/**
 * Reads one measurement from one stored sample.
 *
 * "Angle from vertical" is measured from the downward vertical at the link's
 * first endpoint, so a pendulum hanging at rest reads zero and a positive
 * angle is anticlockwise — the convention every textbook derivation of
 * θ̈ = −(g/L)sinθ assumes.
 */
export function readMeasurement(traj: MechTrajectory, m: Measurement, k: number): number {
  const prep = traj.prep;
  const n = prep.free.length;
  if (k < 0 || k >= traj.count) return NaN;
  const info = MEASUREMENT_INFO[m.kind];

  if (info.scope === 'world') {
    if (m.kind === 'kinetic') return traj.kinetic[k];
    if (m.kind === 'potential') return traj.potential[k];
    if (m.kind === 'total') return traj.kinetic[k] + traj.potential[k];
    if (m.kind === 'totalPx' || m.kind === 'totalPy') {
      const axis = m.kind === 'totalPx' ? 0 : 1;
      let sum = 0;
      for (let i = 0; i < n; i++) sum += prep.mass[i] * traj.vel[k * 2 * n + 2 * i + axis];
      return sum;
    }
    const stores = storesAt(traj, k);
    switch (m.kind) {
      case 'gravitational':
        return stores.gravitational;
      case 'elastic':
        return stores.elastic;
      case 'thermal':
        return stores.thermal;
      case 'chemical':
        return stores.chemical ?? NaN;
      case 'work':
        return stores.work;
      case 'stores':
        return stores.total;
      default:
        return NaN;
    }
  }

  if (info.scope === 'body') {
    const i = prep.freeIndexById.get(m.target);
    if (i === undefined) return NaN;
    const px = traj.pos[k * 2 * n + 2 * i];
    const py = traj.pos[k * 2 * n + 2 * i + 1];
    const vx = traj.vel[k * 2 * n + 2 * i];
    const vy = traj.vel[k * 2 * n + 2 * i + 1];
    switch (m.kind) {
      case 'x':
        return px;
      case 'y':
        return py;
      case 'vx':
        return vx;
      case 'vy':
        return vy;
      case 'speed':
        return Math.hypot(vx, vy);
      case 'momentum':
        return prep.mass[i] * Math.hypot(vx, vy);
      case 'normal':
        return traj.normalForce[k * n + i];
      case 'friction':
        return traj.frictionForce[k * n + i];
      case 'px':
        return prep.mass[i] * vx;
      case 'py':
        return prep.mass[i] * vy;
      case 'ax':
        return traj.acc[k * 2 * n + 2 * i];
      case 'ay':
        return traj.acc[k * 2 * n + 2 * i + 1];
      case 'fx':
        return prep.mass[i] * traj.acc[k * 2 * n + 2 * i];
      case 'fy':
        return prep.mass[i] * traj.acc[k * 2 * n + 2 * i + 1];
      case 'resultant':
        return prep.mass[i] * Math.hypot(traj.acc[k * 2 * n + 2 * i], traj.acc[k * 2 * n + 2 * i + 1]);
      case 'drag': {
        if (prep.world.dragMode === 'none') return 0;
        const speed = Math.hypot(vx, vy);
        return dragAt(prep.world, traj.time[k]) * (prep.world.dragMode === 'linear' ? speed : speed * speed);
      }
      case 'push':
        return pushOnBody(traj, i, k);
      case 'contact': {
        let fx = 0;
        let fy = 0;
        for (let c = traj.touchFrom[k]; c < traj.touchFrom[k + 1]; c++) {
          const touch = traj.touches[c];
          const sign = touch.j === i ? 1 : touch.i === i ? -1 : 0;
          fx += sign * touch.force * touch.nx;
          fy += sign * touch.force * touch.ny;
        }
        return Math.hypot(fx, fy);
      }
      default:
        return NaN;
    }
  }

  const linkIndex = prep.world.links.findIndex((l) => l.id === m.target);
  if (linkIndex < 0) {
    const pulleyIndex = prep.world.pulleys.findIndex((p) => p.id === m.target);
    if (pulleyIndex >= 0 && m.kind === 'force') {
      return traj.pulleyForce[k * prep.world.pulleys.length + pulleyIndex];
    }
    return NaN;
  }
  const prepared = prep.links.find((l) => l.index === linkIndex);
  if (!prepared) return NaN;

  const at = (idx: number, fx: number, fy: number): [number, number] =>
    idx >= 0 ? [traj.pos[k * 2 * n + 2 * idx], traj.pos[k * 2 * n + 2 * idx + 1]] : [fx, fy];
  const velAt = (idx: number): [number, number] =>
    idx >= 0 ? [traj.vel[k * 2 * n + 2 * idx], traj.vel[k * 2 * n + 2 * idx + 1]] : [0, 0];

  const [ax, ay] = at(prepared.ai, prepared.ax, prepared.ay);
  const [bx, by] = at(prepared.bi, prepared.bx, prepared.by);

  switch (m.kind) {
    case 'force':
      return traj.linkForce[k * prep.world.links.length + linkIndex];
    case 'extension':
      return Math.hypot(ax - bx, ay - by) - prepared.length;
    case 'permanent':
      return traj.permanent[k * prep.world.links.length + linkIndex];
    case 'angle': {
      // From the first endpoint toward the second, against straight down.
      const dx = bx - ax;
      const dy = by - ay;
      return (Math.atan2(-dx, -dy) * 180) / Math.PI;
    }
    case 'angularVelocity': {
      const dx = bx - ax;
      const dy = by - ay;
      const r2 = dx * dx + dy * dy;
      if (r2 < 1e-12) return NaN;
      const [avx, avy] = velAt(prepared.ai);
      const [bvx, bvy] = velAt(prepared.bi);
      const rvx = bvx - avx;
      const rvy = bvy - avy;
      // ω = (r × v) / |r|², and the sign convention matches `angle` above.
      return (((dx * rvy - dy * rvx) / r2) * 180) / Math.PI;
    }
    default:
      return NaN;
  }
}

export function measurementLabel(world: MechanicsWorld, m: Measurement): string {
  const info = MEASUREMENT_INFO[m.kind];
  if (info.scope === 'world') return info.label;
  const target =
    world.bodies.find((b) => b.id === m.target)?.label ??
    world.links.find((l) => l.id === m.target)?.label ??
    world.pulleys.find((p) => p.id === m.target)?.label ??
    '?';
  return `${info.label} · ${target}`;
}
