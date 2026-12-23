import { describe, expect, it } from 'vitest';
import {
  DEPTH,
  EARTH_EQUATOR,
  fieldAt,
  forceOn,
  layOut,
  MU0,
  overlapping,
  pieceDial,
  pieceValues,
  potentialAt,
  slideStep,
  slideTo,
  slidPieces,
  startSliding,
  type Piece,
  type PieceKind,
} from '../src/core/physics/magnets';
import { makeProject, makeTab } from '../src/core/defaults';
import { deserialiseProject, serialiseProject } from '../src/core/serialize';
import { usesClock } from '../src/core/embed';
import { alongLine, contourLines, sampleGrid } from '../src/core/math/contours';

/* Magnets, coils, wires and iron, against the results that have closed forms
 * and one published figure for how strongly a square of iron is magnetised. */

let n = 0;
const piece = (kind: PieceKind, x: number, y: number, values: Record<string, number> = {}, over: Partial<Piece> = {}): Piece => ({
  id: `p${n++}`,
  kind,
  x,
  y,
  angle: 0,
  free: false,
  label: '',
  ...over,
  values: { ...pieceValues(kind), ...values },
});

describe('the field', () => {
  it('goes round a straight wire as μ₀I/2πr, anticlockwise when the current comes towards you', () => {
    const board = layOut([piece('wire', 0, 0, { current: 10 })]);
    const b = fieldAt(board, 0.05, 0);
    expect(b.x).toBeCloseTo(0, 12);
    expect(b.y).toBeCloseTo((MU0 * 10) / (2 * Math.PI * 0.05), 12);
    expect(b.y).toBeCloseTo(4e-5, 9);
  });

  it('in the middle of a coil is μ₀NI/L, but for what leaks out of its ends', () => {
    const board = layOut([piece('coil', 0, 0, { length: 200, width: 2, turns: 1000, current: 2 })]);
    const b = fieldAt(board, 0, 0.003);
    // (2/π) tan⁻¹(length ÷ width) is what two finite sheets give at the middle.
    expect(b.x / ((MU0 * 1000 * 2) / 2)).toBeCloseTo((2 / Math.PI) * Math.atan(100), 4);
    expect(Math.abs(b.y)).toBeLessThan(1e-9);
  });

  it('of a coil is that of a bar magnet with the same current round its surface', () => {
    const at: [number, number][] = [[0.09, 0.01], [0, 0.05], [-0.07, -0.04]];
    const coil = layOut([piece('coil', 0, 0, { length: 8, width: 3, turns: 400, current: 5 })]);
    const magnet = layOut([piece('magnet', 0, 0, { length: 8, width: 3, strength: 1000 * MU0 * ((400 * 5) / 0.08) })]);
    for (const [x, y] of at) {
      expect(fieldAt(magnet, x, y).x).toBeCloseTo(fieldAt(coil, x, y).x, 12);
      expect(fieldAt(magnet, x, y).y).toBeCloseTo(fieldAt(coil, x, y).y, 12);
    }
  });

  it('is the curl of the potential, everywhere, iron and all', () => {
    const board = layOut(
      [piece('magnet', -4, 1, {}, { angle: 25 }), piece('coil', 4, -2, { core: 1 }), piece('iron', 0, 4, {}, { angle: 70 }), piece('wire', 1, -5)],
      { x: 2e-5, y: -1e-5 },
    );
    const h = 1e-6;
    for (const [x, y] of [[0.02, 0.01], [-0.09, 0.04], [0.041, -0.021], [-0.041, 0.011], [0.012, -0.0495]]) {
      const b = fieldAt(board, x, y);
      const bx = (potentialAt(board, x, y + h) - potentialAt(board, x, y - h)) / (2 * h);
      const by = -(potentialAt(board, x + h, y) - potentialAt(board, x - h, y)) / (2 * h);
      expect(bx).toBeCloseTo(b.x, 6);
      expect(by).toBeCloseTo(b.y, 6);
    }
  });

  it('runs from north to south outside a magnet', () => {
    const board = layOut([piece('magnet', 0, 0)]);
    expect(fieldAt(board, 0.05, 0).x).toBeGreaterThan(0);
    expect(fieldAt(board, 0, 0.03).x).toBeLessThan(0);
    expect(fieldAt(board, -0.05, 0).x).toBeGreaterThan(0);
  });

  it('of the Earth is 30 µT at the equator, and points north there', () => {
    const board = layOut([piece('earth', 0, 0, { width: 6 }, { angle: 90 })]);
    const equator = fieldAt(board, 0.035, 0);
    // Geographic north is up the page.
    expect(equator.y).toBeGreaterThan(0);
    // Falling as the square of the distance from the middle, in this slice.
    expect(equator.y / (EARTH_EQUATOR * (3 / 3.5) ** 2)).toBeCloseTo(1, 2);
    // At the north magnetic pole a compass needle points down into the ground.
    expect(fieldAt(board, 0, 0.0305).y).toBeLessThan(0);
  });
});

describe('iron', () => {
  it('a square in a steady field is magnetised as published: 2.19 times its area', () => {
    /* A perfectly permeable square, seen end on, takes a moment of
     * Γ(1/4)⁴/8π² = 2.1884 times its area times the field. */
    const side = 0.04;
    const h0 = 1000;
    const board = layOut([piece('iron', 0, 0, { length: 4, width: 4 })], { x: MU0 * h0, y: 0 });
    // Far away only the total moment matters: B = μ₀m/2πr² on the axis.
    const r = 1.5;
    const m = ((fieldAt(board, r, 0).x - MU0 * h0) * 2 * Math.PI * r * r) / MU0;
    expect(m / (h0 * side * side) / 2.1884).toBeGreaterThan(0.95);
    expect(m / (h0 * side * side) / 2.1884).toBeLessThan(1.05);
  });

  it('is attracted to either end of a magnet', () => {
    for (const angle of [0, 180]) {
      const board = layOut([piece('magnet', 0, 0, {}, { angle }), piece('iron', 7, 0)]);
      expect(forceOn(board, 1).x).toBeLessThan(0);
    }
  });

  it('becomes a magnet with a south pole facing a north', () => {
    const board = layOut([piece('magnet', 0, 0), piece('iron', 7, 0)]);
    // The field runs on through it, the same way as in the magnet.
    expect(fieldAt(board, 0.07, 0).x).toBeGreaterThan(0.05);
  });

  it('inside a coil makes the field beyond its ends many times stronger', () => {
    const bare = fieldAt(layOut([piece('coil', 0, 0, { core: 0 })]), 0.06, 0).x;
    const cored = fieldAt(layOut([piece('coil', 0, 0, { core: 1 })]), 0.06, 0).x;
    expect(cored / bare).toBeGreaterThan(2);
  });

  it('does nothing on its own', () => {
    expect(fieldAt(layOut([piece('iron', 0, 0)]), 0.03, 0.01)).toEqual({ x: 0, y: 0 });
  });
});

describe('forces', () => {
  it('between two wires is μ₀I₁I₂/2πd for each metre: together for like currents, apart for opposite', () => {
    const each = (MU0 * 10 * 20) / (2 * Math.PI * 0.04);
    const like = layOut([piece('wire', 0, 0, { current: 10 }), piece('wire', 4, 0, { current: 20 })]);
    expect(forceOn(like, 1).x / DEPTH).toBeCloseTo(-each, 9);
    const unlike = layOut([piece('wire', 0, 0, { current: 10 }), piece('wire', 4, 0, { current: -20 })]);
    expect(forceOn(unlike, 1).x / DEPTH).toBeCloseTo(each, 9);
  });

  it('pulls unlike poles together and pushes like poles apart, equally hard', () => {
    const pull = forceOn(layOut([piece('magnet', 0, 0), piece('magnet', 8, 0)]), 1).x;
    const push = forceOn(layOut([piece('magnet', 0, 0), piece('magnet', 8, 0, {}, { angle: 180 })]), 1).x;
    expect(pull).toBeLessThan(0);
    expect(push).toBeCloseTo(-pull, 9);
  });

  it('are equal and opposite, for every kind of piece', () => {
    const board = layOut([piece('magnet', -5, 0.5, {}, { angle: 20 }), piece('coil', 4, 1, { core: 1, current: 8 }), piece('wire', 0, -4, { current: 40 })]);
    const all = [0, 1, 2].map((i) => forceOn(board, i));
    const size = Math.max(...all.map((f) => Math.hypot(f.x, f.y)));
    expect(all.reduce((s, f) => s + f.x, 0) / size).toBeCloseTo(0, 2);
    expect(all.reduce((s, f) => s + f.y, 0) / size).toBeCloseTo(0, 2);
  });

  it('turns a magnet to line up with the field', () => {
    const board = layOut([piece('magnet', 0, 0, {}, { angle: 90 })], { x: 0.01, y: 0 });
    // Clockwise, towards pointing along x.
    expect(forceOn(board, 0).turn).toBeLessThan(0);
    // mB sin θ, with m = M × area for this depth.
    const m = (0.4 / MU0) * 0.06 * 0.016 * DEPTH;
    expect(forceOn(board, 0).turn).toBeCloseTo(-m * 0.01, 9);
  });

  it('fall as the third power of the distance, far apart, for a slice this deep', () => {
    const at = (d: number) => forceOn(layOut([piece('magnet', 0, 0), piece('magnet', d, 0)]), 1).x;
    expect(Math.log(at(160) / at(80)) / Math.log(2)).toBeCloseTo(-3, 1);
  });
});

describe('field lines', () => {
  it('are whole lines that keep to one height', () => {
    const grid = sampleGrid((x, y) => x * x + y * y, { xMin: -2, xMax: 2, yMin: -2, yMax: 2 }, 80, 80);
    const [circle, ...rest] = contourLines(grid, 1);
    expect(rest).toHaveLength(0);
    expect(circle.closed).toBe(true);
    for (let i = 0; i < circle.xs.length; i++) expect(Math.hypot(circle.xs[i], circle.ys[i])).toBeCloseTo(1, 2);
    const four = contourLines(grid, 5);
    expect(four).toHaveLength(4);
    expect(four.every((l) => !l.closed)).toBe(true);
  });

  it('have marks spaced evenly along them', () => {
    const grid = sampleGrid((x, y) => x * x + y * y, { xMin: -2, xMax: 2, yMin: -2, yMax: 2 }, 80, 80);
    const marks = alongLine(contourLines(grid, 1)[0], (2 * Math.PI) / 8);
    expect(marks).toHaveLength(8);
    for (const m of marks) expect(m.x * m.ux + m.y * m.uy).toBeCloseTo(0, 1);
  });
});

describe('letting go', () => {
  const run = (pieces: Piece[], seconds: number) => {
    const r = startSliding(pieces);
    const step = Math.round(seconds / slideStep);
    while (!slideTo(r, step, 1e9));
    return slidPieces(r, step);
  };

  it('unlike poles slide together and stop when they touch', () => {
    const [a, b] = run([piece('magnet', -5, 0), piece('magnet', 5, 0, {}, { free: true })], 2);
    expect(overlapping(a, b)).toBe(false);
    expect(b.x - a.x - 6).toBeLessThan(0.25);
  });

  it('like poles slide apart', () => {
    const [, b] = run([piece('magnet', -4, 0), piece('magnet', 4, 0, {}, { free: true, angle: 180 })], 0.5);
    expect(b.x).toBeGreaterThan(5);
  });

  it('iron comes to a magnet and a fixed piece never moves', () => {
    const [a, b] = run([piece('magnet', -4, 0), piece('iron', 3, 0, {}, { free: true })], 2);
    expect(a.x).toBe(-4);
    expect(b.x).toBeLessThan(2);
  });
});

describe('dials', () => {
  it('turn a value, a place or a direction', () => {
    const pieces = [piece('coil', 0, 0, {}, { id: 'c.1' })];
    expect(pieceDial(pieces, 'c.1.current')?.set(4)[0].values.current).toBe(4);
    expect(pieceDial(pieces, 'c.1.x')?.set(3)[0].x).toBe(3);
    expect(pieceDial(pieces, 'c.1.angle')?.set(90)[0].angle).toBe(90);
    expect(pieceDial(pieces, 'c.1.nothing')).toBeNull();
    expect(pieceDial(pieces, 'gone.x')).toBeNull();
  });
});

describe('a saved board', () => {
  const reopened = (magnets: unknown) => {
    const tab = makeTab('magnets', 'M');
    const file = JSON.parse(serialiseProject({ ...makeProject(), tabs: [tab], activeTabId: tab.id }));
    file.tabs[0].magnets = magnets;
    return deserialiseProject(JSON.stringify(file)).project.tabs[0].magnets;
  };

  it('comes back as it was', () => {
    const { magnets } = makeTab('magnets');
    expect(reopened(magnets)).toEqual(magnets);
  });

  it('fills in what is missing and drops what makes no sense', () => {
    const back = reopened({
      view: 'nonsense',
      pieces: [{ id: 'a', kind: 'magnet', x: 1, y: 2, values: { length: 0 } }, { id: 'b', kind: 'unicorn' }, 7],
      charges: [{ id: 'q', kind: 'sphere', x: 0, y: 0, values: { charge: 'lots' } }],
      dials: [{ id: 'a.strength', min: 0, max: 100 }, { id: 'b.x' }, { id: 'spark.gap' }],
      selectedId: 'b',
      lineScale: -3,
      values: { 'spark.gap': 0 },
    });
    expect(back.view).toBe('magnets');
    expect(back.pieces).toHaveLength(1);
    expect(back.pieces[0].values.length).toBeGreaterThan(0);
    expect(back.pieces[0].values.strength).toBe(400);
    expect(back.charges[0].values.charge).toBe(20);
    expect(back.dials.map((d) => d.id)).toEqual(['a.strength', 'spark.gap']);
    expect(back.selectedId).toBeNull();
    expect(back.lineScale).toBeNull();
    expect(back.values['spark.gap']).toBeGreaterThan(0);
    // Whatever it holds, it can be laid out.
    expect(Number.isFinite(fieldAt(layOut(back.pieces), 0.1, 0.1).x)).toBe(true);
  });

  it('has a clock only when something on it can move', () => {
    const tab = makeTab('magnets');
    expect(usesClock(tab)).toBe(true);
    tab.magnets.pieces = tab.magnets.pieces.map((p) => ({ ...p, free: false }));
    expect(usesClock(tab)).toBe(false);
    tab.magnets.view = 'spark';
    expect(usesClock(tab)).toBe(true);
  });
});
