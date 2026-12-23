import { describe, expect, it } from 'vitest';
import {
  BREAKDOWN,
  chargeDial,
  chargeValues,
  COULOMB,
  domeAt,
  domeImages,
  driftedPieces,
  driftStep,
  driftTo,
  electricField,
  electricForce,
  electricLines,
  electricPotential,
  ELECTRON_CHARGE,
  electronsMoved,
  fieldPerVolt,
  HANGING_RADIUS,
  hangingForce,
  radiusOf,
  ROD_FULL,
  startDrifting,
  swingBalls,
  type ChargeKind,
  type ChargePiece,
  type Hanging,
} from '../src/core/physics/charges';

/* Static electricity, against Coulomb's law, the statics of a ball on a thread,
 * and the measured voltages at which real sphere gaps spark. */

let n = 0;
const piece = (kind: ChargeKind, x: number, y: number, values: Record<string, number> = {}, over: Partial<ChargePiece> = {}): ChargePiece => ({
  id: `q${n++}`,
  kind,
  x,
  y,
  angle: 0,
  free: false,
  label: '',
  ...over,
  values: { ...chargeValues(kind), ...values },
});

describe('the electric field', () => {
  it('of a sphere is kQ/r², and points away from a positive one', () => {
    const e = electricField([piece('sphere', 0, 0, { charge: 20 })], 0.05, 0);
    expect(e.x).toBeCloseTo((COULOMB * 20e-9) / 0.0025, 3);
    expect(electricField([piece('sphere', 0, 0, { charge: -20 })], 0.05, 0).x).toBeLessThan(0);
  });

  it('is nothing inside a sphere', () => {
    expect(electricField([piece('sphere', 0, 0, { radius: 2 })], 0.01, 0)).toEqual({ x: 0, y: 0 });
  });

  it('is the slope of the potential, near spheres and plates', () => {
    const pieces = [piece('sphere', -3, 1), piece('sphere', 2, -2, { charge: -35 }), piece('plate', 0, 5, {}, { angle: 20 })];
    const h = 1e-6;
    for (const [x, y] of [[0.01, 0.01], [-0.05, 0.03], [0.04, 0.02]]) {
      const e = electricField(pieces, x, y);
      expect(-(electricPotential(pieces, x + h, y) - electricPotential(pieces, x - h, y)) / (2 * h) / e.x).toBeCloseTo(1, 4);
      expect(-(electricPotential(pieces, x, y + h) - electricPotential(pieces, x, y - h)) / (2 * h) / e.y).toBeCloseTo(1, 4);
    }
  });

  it('close to a wide plate is σ/2ε₀, and between two is σ/ε₀ and even', () => {
    const sigma = 50e-9 / 0.3 ** 2;
    const epsilon = 1 / (4 * Math.PI * COULOMB);
    const one = [piece('plate', 0, 0, { charge: 50, length: 30 })];
    expect(electricField(one, 0.002, 0.012).y / (sigma / (2 * epsilon))).toBeGreaterThan(0.9);
    const two = [piece('plate', 0, -1.5, { charge: 50, length: 30 }), piece('plate', 0, 1.5, { charge: -50, length: 30 })];
    const across = [-0.05, 0, 0.05].map((x) => electricField(two, x, 0).y);
    // A little leaks out round the edges, even at ten times as wide as the gap.
    for (const e of across) {
      expect(e / (sigma / epsilon)).toBeGreaterThan(0.88);
      expect(e / (sigma / epsilon)).toBeLessThan(1);
    }
    expect(Math.max(...across) / Math.min(...across)).toBeLessThan(1.02);
  });

  it('of a plate is that of a point charge from far away', () => {
    const e = electricField([piece('plate', 0, 0, { charge: 50, length: 10 })], 0, 4);
    expect(e.y / ((COULOMB * 50e-9) / 16)).toBeCloseTo(1, 2);
  });
});

describe('forces between charges', () => {
  it('are kQq/r²: a quarter as big at twice the distance', () => {
    const at = (d: number) => {
      const pair = [piece('sphere', 0, 0, { charge: 20 }), piece('sphere', d, 0, { charge: 30 })];
      return electricForce(pair, pair[1]).x;
    };
    expect(at(5)).toBeCloseTo((COULOMB * 600e-18) / 0.0025, 9);
    expect(at(5) / at(10)).toBeCloseTo(4, 9);
  });

  it('are equal and opposite, a plate included', () => {
    const all = [piece('sphere', -3, 2, { charge: 40 }), piece('sphere', 4, 1, { charge: -25 }), piece('plate', 0, -4, { charge: 60 })];
    const forces = all.map((p) => electricForce(all, p));
    const size = Math.max(...forces.map((f) => Math.hypot(f.x, f.y)));
    expect(forces.reduce((s, f) => s + f.x, 0) / size).toBeCloseTo(0, 9);
    expect(forces.reduce((s, f) => s + f.y, 0) / size).toBeCloseTo(0, 9);
  });
});

describe('field lines', () => {
  const view = { xMin: -0.1, xMax: 0.1, yMin: -0.06, yMax: 0.06 };
  it('leave a charge evenly, in proportion to it', () => {
    expect(electricLines([piece('sphere', 0, 0)], view, 12)).toHaveLength(12);
    const pair = electricLines([piece('sphere', -6, 0, { charge: 40 }), piece('sphere', 6, 0, { charge: 20 })], view, 16);
    expect(pair).toHaveLength(24);
  });

  it('end on an equal and opposite charge, all of them', () => {
    const pieces = [piece('sphere', -3, 0, { charge: 20 }), piece('sphere', 3, 0, { charge: -20 })];
    const lines = electricLines(pieces, { xMin: -1, xMax: 1, yMin: -1, yMax: 1 }, 12);
    const landed = lines.filter((l) => Math.hypot(l.xs[l.xs.length - 1] - 0.03, l.ys[l.ys.length - 1]) < 0.012);
    expect(landed.length).toBeGreaterThanOrEqual(10);
  });

  it('run into a negative charge on its own', () => {
    const [line] = electricLines([piece('sphere', 0, 0, { charge: -20 })], view, 8);
    const end = Math.hypot(line.xs[line.xs.length - 1], line.ys[line.ys.length - 1]);
    expect(end).toBeLessThan(Math.hypot(line.xs[0], line.ys[0]));
  });
});

describe('letting charges go', () => {
  const after = (pieces: ChargePiece[], seconds: number) => {
    const run = startDrifting(pieces);
    const step = Math.round(seconds / driftStep);
    while (!driftTo(run, step, 1e9));
    return driftedPieces(run, step);
  };

  it('like charges move apart and unlike ones come together and stay', () => {
    const [, b] = after([piece('sphere', -2, 0), piece('sphere', 2, 0, {}, { free: true })], 0.4);
    expect(b.x).toBeGreaterThan(2.5);
    const [c, d] = after([piece('sphere', -2, 0), piece('sphere', 2, 0, { charge: -20 }, { free: true })], 3);
    expect(d.x - c.x).toBeLessThan(1.5);
    expect(Math.hypot(d.x - c.x, d.y - c.y) / 100).toBeGreaterThanOrEqual(radiusOf(c) + radiusOf(d));
  });
});

describe('rubbing', () => {
  it('fills up, and a full rod carries tens of nanocoulombs', () => {
    expect(electronsMoved(0)).toBe(0);
    expect(electronsMoved(8)).toBeGreaterThan(electronsMoved(4));
    expect(electronsMoved(100)).toBeCloseTo(ROD_FULL, -8);
    expect(ROD_FULL * ELECTRON_CHARGE * 1e9).toBeGreaterThan(20);
    expect(ROD_FULL * ELECTRON_CHARGE * 1e9).toBeLessThan(100);
  });
});

describe('two balls on threads', () => {
  const h: Hanging = { left: 30, right: 30, mass: 0.5, thread: 20, apart: 3 };

  it('settle where the push is mg tan θ', () => {
    const run = swingBalls(h, 12);
    const a = run.left[run.left.length - 1];
    const b = run.right[run.right.length - 1];
    expect(a).toBeCloseTo(b, 6);
    expect(a).toBeGreaterThan(0.1);
    expect(hangingForce(h, a, b) / (0.0005 * 9.81 * Math.tan(a))).toBeCloseTo(1, 3);
  });

  it('push each other equally hard however unequal their charges', () => {
    const run = swingBalls({ ...h, left: 10, right: 50 }, 12);
    expect(run.left[run.left.length - 1]).toBeCloseTo(run.right[run.right.length - 1], 6);
  });

  it('hang straight down with nothing on one of them, and swing in and stick when unlike', () => {
    const still = swingBalls({ ...h, right: 0 }, 2);
    expect(still.left[still.left.length - 1]).toBe(0);
    const pulled = swingBalls({ ...h, right: -30 }, 4);
    expect(pulled.touching[pulled.touching.length - 1]).toBe(true);
    expect(pulled.left[pulled.left.length - 1]).toBeLessThan(0);
    expect(HANGING_RADIUS).toBeGreaterThan(0);
  });
});

describe('the dome', () => {
  it('sparks at the voltages real sphere gaps do', () => {
    /* Two 25 cm spheres, one earthed: IEC 60052 Table 2, in kilovolts. The
     * whole of the model is one number for the strength of air, 3 MV/m, which
     * is why it runs a little low at the narrow end. */
    const measured: [number, number][] = [[2, 59], [3, 86], [4, 112], [5, 137], [7.5, 195]];
    for (const [gap, kilovolts] of measured) {
      const limit = BREAKDOWN / fieldPerVolt({ dome: 12.5, ball: 12.5, gap, current: 1 }).strongest / 1000;
      expect(limit / kilovolts).toBeGreaterThan(0.9);
      expect(limit / kilovolts).toBeLessThan(1.05);
    }
  });

  it('on its own holds Q = V × 4πε₀R', () => {
    const { onDome } = domeImages({ dome: 15, ball: 0.5, gap: 1000, current: 1 });
    expect(onDome / (0.15 / COULOMB)).toBeCloseTo(1, 3);
  });

  it('is at one volt all over, and the ball at none', () => {
    const d = { dome: 15, ball: 5, gap: 4, current: 1 };
    const { images } = domeImages(d);
    const volts = (x: number, y: number) => images.reduce((s, i) => s + (COULOMB * i.q) / Math.hypot(x - i.x, y), 0);
    for (const a of [0, 1, 2, 3]) {
      expect(volts(0.15 * Math.cos(a), 0.15 * Math.sin(a))).toBeCloseTo(1, 5);
      expect(volts(0.24 + 0.05 * Math.cos(a), 0.05 * Math.sin(a))).toBeCloseTo(0, 5);
    }
  });

  it('charges, sparks and starts again', () => {
    const d = { dome: 15, ball: 5, gap: 4, current: 2 };
    const first = domeAt(d, 0.2);
    expect(first.sparks).toBe(0);
    expect(domeAt(d, 0.4).volts).toBeCloseTo(2 * first.volts, 6);
    let t = 0;
    while (domeAt(d, t).sparks === 0) t += 0.01;
    expect(domeAt(d, t).volts).toBeLessThan(0.1 * first.limit);
    expect(domeAt({ ...d, current: 0 }, 100).volts).toBe(0);
  });
});

describe('dials', () => {
  it('turn a charge or a place', () => {
    const pieces = [piece('sphere', 0, 0, {}, { id: 'a' })];
    expect(chargeDial(pieces, 'a.charge')?.set(-5)[0].values.charge).toBe(-5);
    expect(chargeDial(pieces, 'a.x')?.set(2)[0].x).toBe(2);
    expect(chargeDial(pieces, 'b.x')).toBeNull();
  });
});
