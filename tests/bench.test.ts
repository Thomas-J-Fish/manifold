import { describe, expect, it } from 'vitest';
import {
  advance,
  createTrajectory,
  prepare,
  readMeasurement,
  sampleAt,
  storesAt,
  wallNeedsFlip,
  type Body,
  type Link,
  type MechanicsWorld,
  type MechTrajectory,
  type MeasurementKind,
  type Push,
  type Surface,
} from '../src/core/physics/mechanics';
import { forcesAt, largestForce, resultantOn } from '../src/core/physics/forces';
import { energyRange, energyScale, joules } from '../src/core/physics/energy';
import { analyseMechanics } from '../src/core/physics/analytic';
import { forceLayers, newtons, tidyFull } from '../src/modes/forceArrows';
import { makeProject, makeTab } from '../src/core/defaults';
import { deserialiseProject, serialiseProject } from '../src/core/serialize';
import type { Layer } from '../src/plot/scene';
import type { TabState } from '../src/core/types';

/* Pushes, energy stores, springs that give way and masses that collide. As in
 * mechanics.test.ts, what each run is held to is a closed form or a
 * conservation law, never a number the engine produced before. */

const G = 9.8;

function body(id: string, x: number, y: number, over: Partial<Body> = {}): Body {
  return { id, kind: 'mass', x, y, vx: 0, vy: 0, mass: 1, radius: 0.1, label: id, colour: '#8b7cf6', ...over };
}
const anchor = (id: string, x: number, y: number): Body => body(id, x, y, { kind: 'anchor', mass: 0 });
function link(id: string, kind: Link['kind'], a: string, b: string, over: Partial<Link> = {}): Link {
  return { id, kind, a, b, length: null, stiffness: 0, damping: 0, label: id, colour: '#38bdf8', ...over };
}
function surface(x0: number, y0: number, x1: number, y1: number, over: Partial<Surface> = {}): Surface {
  return { id: 'floor', x0, y0, x1, y1, muK: 0, muS: 0, restitution: 0, flip: false, label: 'floor', colour: '#94a3b8', ...over };
}
function push(target: string, size: number, over: Partial<Push> = {}): Push {
  return { id: `push-${target}`, body: target, size, angle: 0, shape: 'steady', from: 0, to: null, frequency: 1, label: 'Push', colour: '#f472b6', ...over };
}
function world(over: Partial<MechanicsWorld> = {}): MechanicsWorld {
  return { gravity: G, dragMode: 'none', dragCoefficient: 0, bodies: [], links: [], surfaces: [], pulleys: [], ...over };
}
function run(w: MechanicsWorld, until: number, dt?: number): MechTrajectory {
  const traj = createTrajectory(prepare(w), dt);
  advance(traj, until, 10_000_000);
  expect(traj.failed).toBe(false);
  return traj;
}
const read = (traj: MechTrajectory, kind: MeasurementKind, target: string, t: number): number =>
  readMeasurement(traj, { id: 'm', kind, target, colour: '', visible: true }, sampleAt(traj, t));

/** The largest amount by which the stores and the work done fail to agree. */
function imbalance(traj: MechTrajectory): number {
  const start = storesAt(traj, 0);
  const counted = start.chemical !== null;
  let worst = 0;
  for (let k = 0; k < traj.count; k++) {
    const s = storesAt(traj, k);
    worst = Math.max(worst, Math.abs(s.total - start.total - (counted ? 0 : s.work)));
  }
  return worst;
}

const track = (over: Partial<Surface> = {}) => surface(-100, 0, 100, 0, over);

describe('pushes', () => {
  it('gives F/m, and does work F × s', () => {
    const t = run(world({ bodies: [body('a', 0, 0.1, { mass: 4 })], surfaces: [track()], pushes: [push('a', 10)] }), 3);
    expect(read(t, 'vx', 'a', 3)).toBeCloseTo(7.5, 9);
    expect(read(t, 'x', 'a', 3)).toBeCloseTo(11.25, 9);
    expect(read(t, 'work', '', 3)).toBeCloseTo(112.5, 8);
    expect(read(t, 'kinetic', '', 3)).toBeCloseTo(112.5, 8);
  });

  it('shares the work between kinetic and thermal when there is friction', () => {
    const w = world({
      bodies: [body('a', 0, 0.1, { mass: 2 })],
      surfaces: [track({ muK: 0.25, muS: 0.3 })],
      pushes: [push('a', 12)],
    });
    const t = run(w, 2);
    const a = (12 - 0.25 * 2 * G) / 2;
    const s = 0.5 * a * 4;
    // The first step is spent breaking away, so agreement is to that and not
    // to the last digit.
    expect(read(t, 'x', 'a', 2)).toBeCloseTo(s, 2);
    expect(read(t, 'thermal', '', 2) / read(t, 'x', 'a', 2)).toBeCloseTo(0.25 * 2 * G, 3);
    expect(read(t, 'work', '', 2) / read(t, 'x', 'a', 2)).toBeCloseTo(12, 6);
    expect(imbalance(t)).toBeLessThan(1e-6);
  });

  it('does not move what friction can hold, and friction matches the push', () => {
    const w = world({
      bodies: [body('a', 0, 0.1, { mass: 2 })],
      surfaces: [track({ muK: 0.3, muS: 0.5 })],
      pushes: [push('a', 9)],
    });
    const t = run(w, 2);
    expect(read(t, 'x', 'a', 2)).toBeCloseTo(0, 9);
    expect(read(t, 'friction', 'a', 2)).toBeCloseTo(-9, 9);
    expect(read(t, 'work', '', 2)).toBeCloseTo(0, 9);
  });

  it('gives exactly the right impulse when it starts and stops between steps', () => {
    const w = world({
      gravity: 0,
      bodies: [body('a', 0, 0, { mass: 2 })],
      pushes: [push('a', 6, { from: 0.3337, to: 1.0211 })],
    });
    expect(read(run(w, 2), 'vx', 'a', 2)).toBeCloseTo((6 * (1.0211 - 0.3337)) / 2, 12);
  });

  it('builds up, and rises and falls, with half the impulse of a steady push', () => {
    const at = (shape: Push['shape']) =>
      read(
        run(world({ gravity: 0, bodies: [body('a', 0, 0)], pushes: [push('a', 8, { shape, from: 0.5, to: 1.5 })] }), 2),
        'vx',
        'a',
        shape === 'build' ? 1.5 : 2,
      );
    expect(at('pulse')).toBeCloseTo(4, 6);
    expect(at('build')).toBeCloseTo(4, 6);
  });

  it('points where it is told to', () => {
    const w = world({ gravity: 0, bodies: [body('a', 0, 0)], pushes: [push('a', 5, { angle: 120 })] });
    const t = run(w, 1);
    expect(read(t, 'vx', 'a', 1)).toBeCloseTo(-2.5, 9);
    expect(read(t, 'vy', 'a', 1)).toBeCloseTo((5 * Math.sqrt(3)) / 2, 9);
  });

  it('drives an oscillator to the amplitude (F/m)/√((ω₀²−ω²)² + (2γω)²)', () => {
    const k = 40;
    const m = 1;
    const c = 0.8;
    for (const f of [0.6, 1.0, 1.5]) {
      const w = world({
        gravity: 0,
        bodies: [anchor('wall', -1, 0), body('a', 0, 0, { mass: m })],
        links: [link('s', 'spring', 'wall', 'a', { stiffness: k, damping: c })],
        pushes: [push('a', 2, { shape: 'repeat', frequency: f })],
      });
      const t = run(w, 40);
      let most = 0;
      for (let i = sampleAt(t, 30); i < t.count; i++) most = Math.max(most, Math.abs(t.pos[2 * i]));
      const omega = 2 * Math.PI * f;
      const expected = 2 / m / Math.hypot(k / m - omega * omega, (c / m) * omega);
      expect(most / expected).toBeCloseTo(1, 3);
    }
  });

  it('stops when the chemical store it draws on is empty, and the total never changes', () => {
    const w = world({
      bodies: [body('a', 0, 0.1, { mass: 2 })],
      surfaces: [track()],
      pushes: [push('a', 10)],
      chemical: 60,
    });
    const t = run(w, 4);
    expect(read(t, 'kinetic', '', 4)).toBeCloseTo(60, 2);
    expect(read(t, 'chemical', '', 4)).toBe(0);
    expect(read(t, 'push', 'a', 1)).toBe(10);
    expect(read(t, 'push', 'a', 4)).toBe(0);
    expect(imbalance(t)).toBeLessThan(1e-3);
  });

  it('does not refill a chemical store when it slows something down', () => {
    const w = world({
      bodies: [body('a', 0, 0.1, { mass: 2, vx: 5 })],
      surfaces: [track()],
      pushes: [push('a', 10, { angle: 180, to: 1 })],
      chemical: 50,
    });
    const t = run(w, 1);
    expect(read(t, 'chemical', '', 1)).toBeCloseTo(50, 6);
    expect(read(t, 'thermal', '', 1)).toBeCloseTo(25, 6);
    expect(imbalance(t)).toBeLessThan(1e-6);
  });
});

describe('drag', () => {
  it('reaches √(mg/b), where drag equals weight and the energy all goes to heat', () => {
    const m = 80;
    const b = 0.3;
    const w = world({ dragMode: 'quadratic', dragCoefficient: b, bodies: [body('a', 0, 2000, { mass: m })] });
    const t = run(w, 40);
    const terminal = Math.sqrt((m * G) / b);
    expect(read(t, 'speed', 'a', 40)).toBeCloseTo(terminal, 3);
    expect(read(t, 'drag', 'a', 40)).toBeCloseTo(m * G, 1);
    // v(t) = v∞ tanh(gt/v∞) on the way there.
    expect(read(t, 'speed', 'a', 3)).toBeCloseTo(terminal * Math.tanh((G * 3) / terminal), 6);
    expect(read(t, 'thermal', '', 40) - read(t, 'thermal', '', 39)).toBeCloseTo(m * G * terminal, 0);
    expect(imbalance(t)).toBeLessThan(1e-3);
  });

  it('changes to a new, lower terminal speed when a parachute opens', () => {
    const w = world({
      dragMode: 'quadratic',
      dragCoefficient: 0.3,
      dragChangeAt: 20,
      dragLater: 20,
      bodies: [body('a', 0, 3000, { mass: 80 })],
    });
    const t = run(w, 40);
    expect(read(t, 'speed', 'a', 20)).toBeCloseTo(Math.sqrt((80 * G) / 0.3) * Math.tanh((G * 20) / Math.sqrt((80 * G) / 0.3)), 3);
    expect(read(t, 'speed', 'a', 40)).toBeCloseTo(Math.sqrt((80 * G) / 20), 6);
    expect(imbalance(t)).toBeLessThan(1);
  });

  it('stays stable when the drag is enormous for the mass', () => {
    const w = world({ dragMode: 'linear', dragCoefficient: 2, bodies: [body('a', 0, 0, { mass: 0.002, vx: 3 })] });
    const t = run(w, 1);
    expect(read(t, 'vy', 'a', 1)).toBeCloseTo((-0.002 * G) / 2, 9);
    expect(Math.abs(read(t, 'vx', 'a', 1))).toBeLessThan(1e-9);
  });
});

describe('a spring with a limit of proportionality', () => {
  const k = 50;
  const limit = 10; // newtons, so 0.2 m
  /** Pulled out and let back slowly enough that it is always close to balance. */
  const pulled = (most: number) =>
    run(
      world({
        gravity: 0,
        bodies: [anchor('top', 0, 0), body('a', 0.5, 0, { mass: 0.05 })],
        links: [link('s', 'spring', 'top', 'a', { stiffness: k, damping: 0.6, limit })],
        pushes: [push('a', most, { shape: 'pulse', from: 0, to: 60 })],
      }),
      62,
      1 / 480,
    );

  it('is Hooke’s law up to the limit, and comes all the way back', () => {
    const t = pulled(9);
    expect(read(t, 'extension', 's', 30)).toBeCloseTo(9 / k, 3);
    expect(read(t, 'extension', 's', 15)).toBeCloseTo(4.5 / k, 3);
    expect(read(t, 'extension', 's', 62)).toBeCloseTo(0, 6);
    expect(read(t, 'permanent', 's', 62)).toBe(0);
  });

  it('gives more easily past the limit, and stays stretched afterwards', () => {
    const t = pulled(16);
    const L = limit / k;
    const w = L / 2;
    const furthest = L + w * (Math.exp((16 / k - L) / w) - 1);
    expect(furthest).toBeGreaterThan(16 / k);
    expect(read(t, 'extension', 's', 30)).toBeCloseTo(furthest, 2);
    // Unloading runs parallel to the first part, so it is 16/k short of the
    // furthest point when nothing is pulling on it.
    expect(read(t, 'extension', 's', 62)).toBeCloseTo(furthest - 16 / k, 2);
    expect(read(t, 'permanent', 's', 62)).toBeCloseTo(furthest - 16 / k, 2);
    expect(read(t, 'elastic', '', 62)).toBeLessThan(1e-6);
  });

  it('turns the work it does not give back into heat', () => {
    const t = pulled(16);
    expect(imbalance(t)).toBeLessThan(1e-4);
    expect(read(t, 'thermal', '', 62)).toBeCloseTo(read(t, 'work', '', 62), 4);
    expect(read(t, 'thermal', '', 62)).toBeGreaterThan(0.5);
  });

  it('does not remember a stretch that stayed inside the limit', () => {
    const w = world({
      gravity: 0,
      bodies: [anchor('top', 0, 0), body('a', 0.65, 0)],
      links: [link('s', 'spring', 'top', 'a', { stiffness: k, length: 0.5, limit })],
    });
    const plain = { ...w, links: [{ ...w.links[0], limit: null }] };
    expect(read(run(w, 5), 'x', 'a', 5)).toBe(read(run(plain, 5), 'x', 'a', 5));
  });
});

describe('springs that act one way', () => {
  it('lets two trolleys go: equal and opposite momentum, and ½kx² shared out', () => {
    const w = world({
      gravity: 0,
      bodies: [body('a', -0.1, 0, { mass: 1 }), body('b', 0.1, 0, { mass: 3 })],
      links: [link('s', 'spring', 'a', 'b', { stiffness: 200, length: 0.5, acts: 'push' })],
    });
    const t = run(w, 2);
    expect(read(t, 'totalPx', '', 2)).toBeCloseTo(0, 12);
    expect(read(t, 'px', 'a', 2)).toBeCloseTo(-read(t, 'px', 'b', 2), 12);
    const energy = 0.5 * 200 * 0.3 ** 2;
    expect(read(t, 'kinetic', '', 2)).toBeCloseTo(energy, 2);
    expect(read(t, 'vx', 'a', 2)).toBeCloseTo(-Math.sqrt((2 * energy * 3) / (1 * 4)), 3);
    expect(read(t, 'force', 's', 2)).toBe(0);
    expect(imbalance(t)).toBeLessThan(1e-3);
  });

  it('an elastic string does nothing until it is taut', () => {
    const w = world({
      bodies: [anchor('top', 0, 0), body('a', 0, -0.2)],
      links: [link('s', 'spring', 'top', 'a', { stiffness: 80, length: 1, acts: 'pull' })],
    });
    const t = run(w, 0.3);
    expect(read(t, 'y', 'a', 0.3)).toBeCloseTo(-0.2 - 0.5 * G * 0.09, 9);
    // Energy gives the lowest point: mg(0.8 + x) = ½kx².
    const long = run(w, 3);
    let lowest = 0;
    for (let k = 0; k < long.count; k++) lowest = Math.min(lowest, long.pos[4 * 0 + 2 * k + 1]);
    const x = (G + Math.sqrt(G * G + 2 * 80 * G * 0.8)) / 80;
    expect(lowest).toBeCloseTo(-(1 + x), 3);
  });
});

describe('collisions', () => {
  const head = (e: number, m1 = 2, m2 = 3, u1 = 4, u2 = -1): MechanicsWorld =>
    world({
      gravity: 0,
      collide: true,
      bounce: e,
      bodies: [body('a', -2, 0, { mass: m1, vx: u1 }), body('b', 1.03, 0, { mass: m2, vx: u2 })],
    });

  it.each([1, 0.6, 0.25, 0])('head on with e = %s: momentum, separation speed and energy lost', (e) => {
    const [m1, m2, u1, u2] = [2, 3, 4, -1];
    const t = run(head(e), 2);
    const p = m1 * u1 + m2 * u2;
    const v1 = (p - m2 * e * (u1 - u2)) / (m1 + m2);
    const v2 = (p + m1 * e * (u1 - u2)) / (m1 + m2);
    expect(read(t, 'vx', 'a', 2)).toBeCloseTo(v1, 12);
    expect(read(t, 'vx', 'b', 2)).toBeCloseTo(v2, 12);
    for (let k = 0; k < t.count; k++) {
      expect(readMeasurement(t, { id: '', kind: 'totalPx', target: '', colour: '', visible: true }, k)).toBeCloseTo(p, 12);
    }
    const lost = (0.5 * (1 - e * e) * m1 * m2 * (u1 - u2) ** 2) / (m1 + m2);
    expect(read(t, 'thermal', '', 2)).toBeCloseTo(lost, 10);
    // And in the right place: they meet at (3.03 − 0.2)/5 seconds exactly.
    const meet = 2.83 / 5;
    expect(t.impacts).toHaveLength(1);
    expect(t.impacts[0].t).toBeCloseTo(meet, 10);
    expect(read(t, 'x', 'a', 2)).toBeCloseTo(-2 + u1 * meet + v1 * (2 - meet), 9);
    expect(read(t, 'x', 'b', 2)).toBeCloseTo(1.03 + u2 * meet + v2 * (2 - meet), 9);
  });

  it('passes straight through when collisions are off', () => {
    const t = run({ ...head(1), collide: undefined }, 2);
    expect(read(t, 'x', 'a', 2)).toBeCloseTo(6, 9);
    expect(t.impacts).toHaveLength(0);
  });

  it('only changes the motion along the line of centres when it is oblique', () => {
    // Centres 0.12 apart sideways at contact with radii summing to 0.2, so the
    // line of centres is at sin⁻¹0.6 to the direction of travel.
    const w = world({
      gravity: 0,
      collide: true,
      bounce: 0.5,
      bodies: [body('a', -1, 0, { mass: 1, vx: 5 }), body('b', 0, 0.12, { mass: 2 })],
    });
    const t = run(w, 1);
    const n = [0.8, 0.6];
    const along = 5 * n[0];
    const impulse = (1.5 * along) / (1 + 1 / 2);
    expect(read(t, 'vx', 'a', 1)).toBeCloseTo(5 - impulse * n[0], 9);
    expect(read(t, 'vy', 'a', 1)).toBeCloseTo(-impulse * n[1], 9);
    expect(read(t, 'vx', 'b', 1)).toBeCloseTo((impulse * n[0]) / 2, 9);
    expect(read(t, 'vy', 'b', 1)).toBeCloseTo((impulse * n[1]) / 2, 9);
    expect(read(t, 'totalPy', '', 1)).toBeCloseTo(0, 12);
  });

  it('carries a blow along a row, and only the last one leaves', () => {
    const w = world({
      gravity: 0,
      collide: true,
      bounce: 1,
      bodies: [0, 1, 2, 3, 4].map((i) => body(`b${i}`, i === 0 ? -1 : i * 0.2, 0, { vx: i === 0 ? 2 : 0 })),
    });
    const t = run(w, 1.5);
    expect(read(t, 'vx', 'b4', 1.5)).toBeCloseTo(2, 9);
    for (const id of ['b0', 'b1', 'b2', 'b3']) expect(read(t, 'vx', id, 1.5)).toBeCloseTo(0, 9);
  });

  it('pushes two blocks along together with a force of m₂F/(m₁ + m₂) between them', () => {
    const w = world({
      collide: true,
      bodies: [body('a', 0, 0.1, { mass: 3 }), body('b', 0.2, 0.1, { mass: 1 })],
      surfaces: [track()],
      pushes: [push('a', 8)],
    });
    const t = run(w, 2);
    expect(read(t, 'vx', 'a', 2)).toBeCloseTo(4, 6);
    expect(read(t, 'contact', 'b', 2)).toBeCloseTo(2, 6);
    expect(read(t, 'contact', 'a', 2)).toBe(read(t, 'contact', 'b', 2));
    const pair = forcesAt(t, sampleAt(t, 2)).filter((f) => f.kind === 'contact');
    expect(pair).toHaveLength(2);
    expect(pair[0].fx).toBeCloseTo(-pair[1].fx, 12);
    expect(pair[0].on).toBe(pair[1].by);
    expect(pair[0].by).toBe(pair[1].on);
  });

  it('shares what holds two touching blocks still between the floor under each', () => {
    // Singular as rigid bodies: the floor and the other block both hold each
    // one. Heavy on purpose, since what settles it must not depend on size.
    const blocks = (force: number) =>
      run(
        world({
          collide: true,
          bodies: [body('a', 0, 0.1, { mass: 4000 }), body('b', 0.2, 0.1, { mass: 4000 })],
          surfaces: [track({ muK: 0.3, muS: 0.4 })],
          pushes: [push('a', force)],
        }),
        2,
      );
    const held = blocks(0.39 * 8000 * G);
    expect(Math.abs(read(held, 'x', 'a', 2))).toBeLessThan(1e-6);
    expect(read(held, 'friction', 'a', 2)).toBeCloseTo(read(held, 'friction', 'b', 2), -1);
    const moving = blocks(0.41 * 8000 * G);
    expect(read(moving, 'ax', 'b', 2)).toBeCloseTo(0.11 * G, 6);
  });

  it('stays together after e = 0, and separates if something pulls', () => {
    const stuck = run(head(0), 3);
    expect(read(stuck, 'x', 'b', 3) - read(stuck, 'x', 'a', 3)).toBeCloseTo(0.2, 9);
    const w = { ...head(0), pushes: [push('b', 6, { from: 1 })] };
    expect(read(run(w, 2), 'x', 'b', 2) - read(run(w, 2), 'x', 'a', 2)).toBeCloseTo(0.2 + 1, 2);
  });

  it('does not count masses on the two ends of a rod as colliding', () => {
    const w = world({
      collide: true,
      bodies: [anchor('p', 0, 0), body('a', 0.3, 0), body('b', 0.45, 0)],
      links: [link('r1', 'rod', 'p', 'a'), link('r2', 'rod', 'a', 'b')],
    });
    const free = run({ ...w, collide: false }, 2);
    expect(read(run(w, 2), 'x', 'b', 2)).toBe(read(free, 'x', 'b', 2));
  });
});

describe('energy stores', () => {
  it('returns a ball that loses nothing to the height it fell from, bounce after bounce', () => {
    const w = world({ bodies: [body('a', 0, 2.1)], surfaces: [track({ restitution: 1 })] });
    const t = run(w, 13);
    const fall = Math.sqrt((2 * 2) / G);
    for (const n of [1, 5, 9]) expect(read(t, 'y', 'a', 2 * n * fall)).toBeCloseTo(2.1, 3);
    expect(Math.abs(read(t, 'thermal', '', 13))).toBeLessThan(1e-9);
    expect(imbalance(t)).toBeLessThan(1e-9);
  });

  it('puts mgh(1 − e²) into the thermal store at the first bounce', () => {
    const e = 0.7;
    const w = world({ bodies: [body('a', 0, 2.1, { mass: 3 })], surfaces: [track({ restitution: e })] });
    const t = run(w, 1);
    expect(read(t, 'thermal', '', 1)).toBeCloseTo(3 * G * 2 * (1 - e * e), 9);
  });

  it('puts all of ½mv² into the thermal store when a block skids to rest', () => {
    const w = world({ bodies: [body('a', 0, 0.1, { mass: 5, vx: 6 })], surfaces: [track({ muK: 0.4, muS: 0.5 })] });
    const t = run(w, 4);
    expect(read(t, 'thermal', '', 4)).toBeCloseTo(90, 4);
    expect(read(t, 'x', 'a', 4)).toBeCloseTo(36 / (2 * 0.4 * G), 2);
  });

  it('accounts for the jerk when a slack rope is pulled tight', () => {
    const w = world({
      bodies: [anchor('top', 0, 0), body('a', 0, -0.5, { mass: 2 })],
      links: [link('r', 'rope', 'top', 'a', { length: 1 })],
    });
    const t = run(w, 2);
    // Everything it gained falling half a metre.
    expect(read(t, 'thermal', '', 2)).toBeCloseTo(2 * G * 0.5, 2);
    expect(imbalance(t)).toBeLessThan(1e-2);
  });

  it('holds the total of a rope over a pulley, which used to lose a quarter of a joule', () => {
    const w = world({
      bodies: [body('a', -0.32, -1.2, { mass: 3 }), body('b', 0.32, -3.2, { mass: 2 })],
      pulleys: [{ id: 'p', x: 0, y: 2.4, a: 'a', b: 'b', length: null, radius: 0.24, label: 'p', colour: '' }],
    });
    expect(imbalance(run(w, 1.5))).toBeLessThan(1e-7);
  });

  it('measures gravitational energy from wherever the scene says', () => {
    const w = world({ bodies: [body('a', 0, 5, { mass: 2 })], datum: 3 });
    expect(read(run(w, 0.1), 'gravitational', '', 0)).toBeCloseTo(2 * G * 2, 12);
  });
});

describe('a surface is solid from one side', () => {
  const shelf = surface(-1, 1, 1, 1);

  it('lets something roll underneath without being picked up', () => {
    const w = world({
      gravity: 0,
      bodies: [body('a', -3, 0.5, { vx: 3 })],
      surfaces: [shelf],
    });
    const t = run(w, 2);
    expect(read(t, 'y', 'a', 2)).toBeCloseTo(0.5, 12);
    expect(read(t, 'x', 'a', 2)).toBeCloseTo(3, 9);
  });

  it('lets a ball up past it, and catches it on the way down', () => {
    const t = run(world({ bodies: [body('a', 0, 0, { vy: 6 })], surfaces: [shelf] }), 2);
    const up = 0.4;
    expect(read(t, 'y', 'a', up)).toBeCloseTo(6 * up - 0.5 * G * up * up, 9);
    expect(read(t, 'y', 'a', 2)).toBeCloseTo(1.1, 6);
  });

  it('lets one fall back that did not quite make it', () => {
    // Tops out with its middle just above the shelf and its edge still in it.
    const t = run(world({ bodies: [body('a', 0, 0, { vy: Math.sqrt(2 * G * 1.05) })], surfaces: [shelf] }), 1.2);
    expect(read(t, 'y', 'a', 1.2)).toBeLessThan(-1);
  });

  it('has a wall face whatever is on the bench, however it is drawn', () => {
    const trolley = body('a', 0, 0.5, { vx: 3 });
    for (const [x0, y0, x1, y1] of [[2, 0, 2, 1], [2, 1, 2, 0], [2, 0, 2.1, 1], [2.1, 1, 2, 0], [2.1, 0, 2, 1]]) {
      const flip = wallNeedsFlip(x0, y0, x1, y1, [trolley]);
      const wall = surface(x0, y0, x1, y1, { flip, restitution: 1 });
      expect(read(run(world({ gravity: 0, bodies: [trolley], surfaces: [wall] }), 1), 'vx', 'a', 1)).toBeLessThan(-2.8);
    }
    // A floor is a floor wherever the masses are.
    expect(wallNeedsFlip(-1, 2, 1, 2, [trolley])).toBe(false);
  });

  it('still lifts out something that was placed a little way into it', () => {
    const t = run(world({ bodies: [body('a', 0, 1.06)], surfaces: [shelf] }), 1);
    expect(read(t, 'y', 'a', 1)).toBeCloseTo(1.1, 4);
  });
});

describe('the list of forces', () => {
  const busy = world({
    dragMode: 'linear',
    dragCoefficient: 0.4,
    collide: true,
    bounce: 0.2,
    bodies: [
      anchor('wall', -3, 0.2),
      body('a', -1.5, 0.2, { mass: 2, radius: 0.2 }),
      body('b', -0.9, 0.2, { mass: 1, radius: 0.2, vx: -1 }),
      body('c', 1.6, -1, { mass: 1.5 }),
    ],
    links: [link('s', 'spring', 'wall', 'a', { stiffness: 30, length: 1.2 })],
    surfaces: [surface(-5, 0, 1, 0, { muK: 0.1, muS: 0.2 })],
    pulleys: [{ id: 'p', x: 1.6, y: 0.2, a: 'b', b: 'c', length: null, radius: 0.1, label: 'p', colour: '' }],
    pushes: [push('a', 5, { shape: 'repeat', frequency: 0.7 })],
  });

  it('adds up to mass × acceleration on every mass, all the way through', () => {
    const t = run(busy, 0.9);
    for (let k = 0; k < t.count; k += 7) {
      const forces = forcesAt(t, k);
      for (const [i, b] of t.prep.free.entries()) {
        let fx = 0;
        let fy = 0;
        for (const f of forces) if (f.on === b.id) (fx += f.fx), (fy += f.fy);
        expect(fx).toBeCloseTo(b.mass * t.acc[k * 6 + 2 * i], 6);
        expect(fy).toBeCloseTo(b.mass * t.acc[k * 6 + 2 * i + 1], 6);
      }
    }
  });

  it('has an equal and opposite partner for every force between two things on the bench', () => {
    const t = run(busy, 0.9);
    for (const k of [0, 60, 200]) {
      const forces = forcesAt(t, k).filter((f) => f.by !== '' && f.on !== 'p' && f.by !== 'p');
      expect(forces.length).toBeGreaterThan(3);
      for (const f of forces) {
        const partner = forces.find((g) => g.kind === f.kind && g.on === f.by && g.by === f.on);
        expect(partner, `${f.kind} on ${f.on}`).toBeDefined();
        expect(partner!.fx).toBeCloseTo(-f.fx, 12);
        expect(partner!.fy).toBeCloseTo(-f.fy, 12);
      }
    }
  });

  it('calls balanced forces balanced', () => {
    const t = run(world({ bodies: [body('a', 0, 0.1, { mass: 3 })], surfaces: [track()] }), 1);
    const forces = forcesAt(t, 100);
    expect(forces.filter((f) => !f.onFixed)).toHaveLength(2);
    expect(resultantOn(forces, 'a').size).toBe(0);
    expect(largestForce(t)).toBeCloseTo(3 * G, 6);
  });

  it('has nothing to draw when nothing acts', () => {
    const t = run(world({ gravity: 0, bodies: [body('a', 0, 0, { vx: 1 })] }), 1);
    expect(forcesAt(t, 10)).toEqual([]);
  });
});

describe('energy bars', () => {
  it('lists the stores a run uses, and no others', () => {
    const slide = run(world({ bodies: [body('a', 0, 0.1, { vx: 3 })], surfaces: [track({ muK: 0.3, muS: 0.3 })], datum: 0.1 }), 2);
    expect(energyRange(slide).shown).toEqual(['kinetic', 'thermal']);
    const thrown = run(world({ bodies: [body('a', 0, 0)], pushes: [push('a', 20, { angle: 90 })], chemical: 12 }), 1);
    expect(energyRange(thrown).shown).toEqual(['chemical', 'kinetic', 'gravitational']);
    expect(energyRange(thrown).pushed).toBe(false);
    const pushed = run(world({ gravity: 0, bodies: [body('a', 0, 0)], pushes: [push('a', 2)] }), 1);
    expect(energyRange(pushed)).toMatchObject({ shown: ['kinetic'], pushed: true, lowest: 0 });
  });

  it('has one scale that everything in the run fits on', () => {
    const fall = run(world({ bodies: [body('a', 0, 2)] }), 1);
    const range = energyRange(fall);
    const { top, bottom } = energyScale(range.largest, range.lowest);
    for (let k = 0; k < fall.count; k++) {
      const s = storesAt(fall, k);
      for (const v of [s.kinetic, s.gravitational, s.total]) {
        expect(v).toBeLessThanOrEqual(top);
        expect(v).toBeGreaterThanOrEqual(bottom);
      }
    }
    // It falls below y = 0, so the gravitational store goes below zero.
    expect(bottom).toBeLessThan(0);
  });

  it('writes amounts to the places the scale deserves', () => {
    expect(joules(12.3456, 40)).toBe('12.3 J');
    expect(joules(98000, 98000)).toBe('98.0 kJ');
    expect(joules(-0.0001, 5)).toBe('0.00 J');
    expect(joules(-3.2, 5)).toBe('−3.20 J');
  });
});

describe('force arrows', () => {
  const viewport = { xMin: -5, xMax: 5, yMin: -5, yMax: 5 };
  const options = {
    layout: 'apart' as const,
    full: 20,
    values: true,
    resultant: true,
    velocities: false,
    pairs: false,
    only: '',
    viewport,
    radiusOf: () => 0.2,
    nameOf: (id: string) => id,
  };
  type Arrow = { x0: number; y0: number; x1: number; y1: number; colour: string };
  const arrows = (layers: Layer[]): Arrow[] =>
    layers.flatMap((l) =>
      l.type === 'arrows'
        ? l.arrows.map((a) => ({
            x0: a.x - a.dx / 2,
            y0: a.y - a.dy / 2,
            x1: a.x + a.dx / 2,
            y1: a.y + a.dy / 2,
            colour: l.colour as string,
          }))
        : [],
    );
  const words = (layers: Layer[]): string[] => layers.flatMap((l) => (l.type === 'text' ? [l.text] : []));

  const slope = Math.atan(0.75);
  const onSlope = run(
    world({
      bodies: [body('a', 1 - 0.1 * 0.6, 0.75 + 0.1 * 0.8, { mass: 2 })],
      surfaces: [surface(-4, -3, 4, 3, { muK: 0.8, muS: 0.9 })],
    }),
    0.5,
  );
  const forces = forcesAt(onSlope, 60);

  it('makes every arrow as long as its force is big, on one scale', () => {
    const drawn = arrows(forceLayers(forces, options));
    expect(drawn).toHaveLength(3);
    const length = (a: Arrow) => Math.hypot(a.x1 - a.x0, a.y1 - a.y0);
    const perNewton = length(drawn[0]) / (2 * G);
    expect(length(drawn[1]) / perNewton).toBeCloseTo(2 * G * Math.cos(slope), 4);
    expect(length(drawn[2]) / perNewton).toBeCloseTo(2 * G * Math.sin(slope), 4);
    // A full-length one is a set share of the view.
    expect(perNewton * 20).toBeCloseTo(2.7, 9);
  });

  it('ends where it began, tip to tail, when the forces balance', () => {
    const drawn = arrows(forceLayers(forces, { ...options, layout: 'chain' }));
    expect(drawn[2].x1).toBeCloseTo(drawn[0].x0, 4);
    expect(drawn[2].y1).toBeCloseTo(drawn[0].y0, 4);
    for (let i = 1; i < 3; i++) expect(drawn[i].x0).toBeCloseTo(drawn[i - 1].x1, 12);
    expect(words(forceLayers(forces, { ...options, layout: 'chain' }))).toContain('Resultant 0 N: the forces balance');
  });

  it('splits only the weight along a slope, into mg sin α and mg cos α', () => {
    const text = words(forceLayers(forces, { ...options, layout: 'slope' }));
    expect(text).toContain(newtons(2 * G * 0.6, 20));
    expect(text).toContain(newtons(2 * G * 0.8, 20));
    // Weight in three arrows, the other two in one each.
    expect(arrows(forceLayers(forces, { ...options, layout: 'slope' }))).toHaveLength(5);
    // Level and upright, it is the other two that are at a slant.
    expect(arrows(forceLayers(forces, { ...options, layout: 'parts' }))).toHaveLength(7);
  });

  it('sets forces along one line side by side', () => {
    const w = world({ bodies: [body('a', 0, 0.1)], surfaces: [track()], pushes: [push('a', 5), push('a', 3)] });
    const [p, q] = arrows(forceLayers(forcesAt(run(w, 0.1), 5), options)).filter((a) => a.colour === '#c084fc');
    expect(Math.abs(p.y0 - q.y0)).toBeGreaterThan(0.3);
  });

  it('chooses a scale just above the largest force', () => {
    expect(tidyFull(19.6)).toBe(20);
    expect(tidyFull(20)).toBe(20);
    expect(tidyFull(784)).toBe(800);
    expect(tidyFull(0.0121)).toBeCloseTo(0.015, 12);
    expect(tidyFull(0)).toBe(1);
  });
});

describe('the formulas beside the bench', () => {
  const named = (w: MechanicsWorld) => analyseMechanics(w, prepare(w));
  const value = (w: MechanicsWorld, label: RegExp) => named(w).quantities.find((q) => label.test(q.label))?.value ?? NaN;

  it('predicts a collision', () => {
    const w = world({
      collide: true,
      bounce: 0.4,
      bodies: [body('a', -2, 0.1, { mass: 2, vx: 3, label: 'A' }), body('b', 1, 0.1, { mass: 1, vx: -1, label: 'B' })],
      surfaces: [track()],
    });
    const t = run(w, 2);
    expect(named(w).title).toBe('Collision in a straight line');
    expect(value(w, /^A/)).toBeCloseTo(read(t, 'vx', 'a', 2), 9);
    expect(value(w, /^B/)).toBeCloseTo(read(t, 'vx', 'b', 2), 9);
    expect(value(w, /lost/)).toBeCloseTo(read(t, 'thermal', '', 2), 9);
    // Not when they pass through each other, or are going apart, or it is rough.
    expect(named({ ...w, collide: false }).title).toMatch(/No standard form/);
    expect(named({ ...w, bodies: [w.bodies[0], { ...w.bodies[1], vx: 5 }] }).title).toMatch(/No standard form/);
    expect(named({ ...w, surfaces: [track({ muK: 0.2, muS: 0.2 })] }).title).toMatch(/No standard form/);
  });

  it('predicts an explosion', () => {
    const w = world({
      bodies: [body('a', -0.2, 0.1, { mass: 1, label: 'A' }), body('b', 0.2, 0.1, { mass: 4, label: 'B' })],
      links: [link('s', 'spring', 'a', 'b', { stiffness: 100, length: 0.8, acts: 'push' })],
      surfaces: [track()],
    });
    const t = run(w, 1);
    expect(named(w).title).toBe('Pushed apart by a spring');
    expect(value(w, /^A/)).toBeCloseTo(read(t, 'vx', 'a', 1), 2);
    expect(value(w, /^B/)).toBeCloseTo(read(t, 'vx', 'b', 1), 2);
  });

  it('predicts a push along the ground, at a slant too, and knows when it will not move', () => {
    const w = (size: number, angle = 0) =>
      world({
        bodies: [body('a', 0, 0.1, { mass: 3 })],
        surfaces: [track({ muK: 0.2, muS: 0.3 })],
        pushes: [push('a', size, { angle, to: 1 })],
      });
    for (const [size, angle] of [[12, 0], [12, 180], [14, 30], [14, -25]]) {
      const t = run(w(size, angle), 1);
      expect(value(w(size, angle), /Acceleration/)).toBeCloseTo(read(t, 'ax', 'a', 0.5), 6);
      const overlay = named(w(size, angle)).overlay!;
      const longer = run(w(size, angle), 3);
      expect(overlay.fn(1.4)).toBeCloseTo(read(longer, 'vx', 'a', 1.4), 1);
      expect(overlay.fn(2.9)).toBeCloseTo(read(longer, 'vx', 'a', 2.9), 1);
    }
    expect(named(w(8)).title).toBe('Held still by friction');
    expect(read(run(w(8), 1), 'x', 'a', 1)).toBeCloseTo(0, 9);
  });

  it('predicts terminal speed, and the amplitude of a driven spring', () => {
    const fall = world({ dragMode: 'quadratic', dragCoefficient: 0.5, bodies: [body('a', 0, 900, { mass: 60 })] });
    const t = run(fall, 25);
    expect(value(fall, /Terminal/)).toBeCloseTo(read(t, 'speed', 'a', 25), 4);
    expect(named(fall).overlay!.fn(4)).toBeCloseTo(read(t, 'speed', 'a', 4), 6);

    const driven = world({
      gravity: 0,
      bodies: [anchor('wall', -1, 0), body('a', 0, 0, { mass: 0.6 })],
      links: [link('s', 'spring', 'wall', 'a', { stiffness: 40, damping: 0.5 })],
      pushes: [push('a', 3, { shape: 'repeat', frequency: 1.3 })],
    });
    const long = run(driven, 40);
    let most = 0;
    for (let k = sampleAt(long, 35); k < long.count; k++) most = Math.max(most, Math.abs(long.pos[2 * k]));
    expect(most / value(driven, /Steady amplitude/)).toBeCloseTo(1, 3);
  });

  it('says how far a spring with a limit will hang', () => {
    const w = world({
      bodies: [anchor('top', 0, 0), body('a', 0, -1, { mass: 1.5 })],
      links: [link('s', 'spring', 'top', 'a', { stiffness: 50, length: 1, limit: 10, damping: 12 })],
    });
    // Lowered onto it gently: an upward push that fades as the weight comes on.
    const held = { ...w, gravity: 0, pushes: [push('a', 1.5 * G, { angle: 270, shape: 'build', to: 20 })] };
    expect(value(w, /at rest/)).toBeCloseTo(read(run(held, 24), 'extension', 's', 24), 3);
  });

  it('does not call a pendulum simple when something is pushing it', () => {
    const w = world({
      bodies: [anchor('p', 0, 0), body('a', 0.5, -1)],
      links: [link('r', 'rod', 'p', 'a')],
    });
    expect(named(w).title).toBe('Simple pendulum');
    expect(named({ ...w, pushes: [push('a', 1)] }).title).toMatch(/No standard form/);
  });
});

describe('scenes on disk', () => {
  const reopen = (mechanics: unknown): TabState['mechanics'] => {
    const project = makeProject('test');
    const tab = { ...makeTab('mechanics'), mechanics };
    const text = JSON.stringify({ ...project, tabs: [tab], activeTabId: tab.id });
    return deserialiseProject(text, 'test').project.tabs[0].mechanics;
  };

  it('reads a file from before any of this as it was: nothing pushed, nothing collides', () => {
    const old = {
      world: {
        gravity: 9.8,
        dragMode: 'none',
        dragCoefficient: 0.05,
        bodies: [body('a', -1, 0, { vx: 1 }), body('b', 1, 0)],
        links: [link('s', 'spring', 'a', 'b', { stiffness: 20 })],
        surfaces: [],
        pulleys: [],
      },
      measurements: [{ id: 'm', kind: 'total', target: '', colour: '#fff', visible: true }],
      showForces: true,
    };
    const cfg = reopen(old);
    expect(cfg.world).toMatchObject({ pushes: [], collide: false, chemical: 0, datum: 0, dragChangeAt: null });
    expect(cfg.showForceValues).toBe(false);
    expect(cfg.world.links[0]).toEqual(old.world.links[0]);
    expect(cfg.world.bodies).toEqual(old.world.bodies);
    expect(cfg.measurements).toHaveLength(1);
    // And runs the same as the world it describes.
    expect(read(run(cfg.world, 1), 'x', 'a', 1)).toBe(read(run(old.world as MechanicsWorld, 1), 'x', 'a', 1));
  });

  it('keeps every new setting through a save', () => {
    const tab = makeTab('mechanics');
    tab.mechanics = {
      ...tab.mechanics,
      forceLayout: 'slope',
      forcesOn: 'bob',
      showResultant: true,
      showForcePairs: true,
      forceScale: 40,
      showImpact: false,
      plotMode: 'phase',
      world: {
        ...tab.mechanics.world,
        bodies: [{ ...tab.mechanics.world.bodies[0] }, { ...tab.mechanics.world.bodies[1], shape: 'block' }],
        links: [{ ...tab.mechanics.world.links[0], kind: 'spring', acts: 'pull', limit: 12 }],
        pushes: [push('bob', 7, { shape: 'pulse', from: 1, to: 2, angle: 45 })],
        collide: true,
        bounce: 0.3,
        chemical: 25,
        datum: -1,
        dragChangeAt: 4,
        dragLater: 9,
      },
    };
    const project = { ...makeProject('test'), tabs: [tab], activeTabId: tab.id };
    const again = deserialiseProject(serialiseProject(project), 'test').project.tabs[0];
    expect(again.mechanics).toEqual(tab.mechanics);
  });

  it('drops a push on something that is not there, and a measurement it has never heard of', () => {
    const base = makeTab('mechanics').mechanics;
    const cfg = reopen({
      ...base,
      world: { ...base.world, pushes: [push('ghost', 3), push('pivot', 3), push('bob', 3)] },
      measurements: [{ id: 'x', kind: 'charm', target: 'bob', colour: '#fff', visible: true }],
      forceLayout: 'sideways',
    });
    expect(cfg.world.pushes!.map((p) => p.body)).toEqual(['bob']);
    expect(cfg.measurements).toEqual([]);
    expect(cfg.forceLayout).toBe('apart');
  });
});
