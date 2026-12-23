import { describe, expect, it } from 'vitest';
import { advanceBox, createBox, kinetic, pair, settle, touching, type BoxSpec } from '../src/core/physics/particles';
import { extendRun, FRAME, MATCHED, matchedPower, rewindRun, startRun, steadyRun } from '../src/core/physics/boxRun';
import { bondsEach, foundAt, heating, SUBSTANCE_BY_ID } from '../src/core/physics/heating';

/* Particles that attract: that the sums are right, and that what the lessons say
 * about solids, liquids and gases is something they really do. */

const spec = (over: Partial<BoxSpec> = {}): BoxSpec => ({ count: 60, width: 16, height: 20, lid: null, grip: 3.5, gravity: 0.05, start: 0.15, seed: 3, ...over });

describe('one pair', () => {
  it('sits a diameter apart, one bond down', () => {
    expect(pair(1, 6).push).toBeCloseTo(0, 12);
    expect(pair(1, 6).energy).toBeCloseTo(-1, 4);
    expect(pair(0.9, 6).push).toBeGreaterThan(0);
    expect(pair(1.3, 6).push).toBeLessThan(0);
  });

  it('is pushed by the slope of its own energy', () => {
    for (const r of [0.9, 1.1, 1.7, 2.6]) {
      const slope = (pair(r + 1e-6, 3.5).energy - pair(r - 1e-6, 3.5).energy) / 2e-6;
      expect(pair(r, 3.5).push * r).toBeCloseTo(-slope, 6);
    }
  });
});

describe('the box', () => {
  it('neither makes nor loses energy when it is left alone', () => {
    for (const temperature of [0.15, 0.55, 1.6]) {
      const box = createBox(spec({ start: temperature }));
      settle(box, temperature, 10);
      const before = kinetic(box) + box.potential;
      advanceBox(box, 4000, 0);
      expect(Math.abs(kinetic(box) + box.potential - before)).toBeLessThan(0.004 * 60);
    }
  });

  it('has exactly the heat it was given', () => {
    const box = createBox(spec());
    const before = kinetic(box) + box.potential;
    advanceBox(box, 5000, 2);
    expect(box.supplied + box.owed).toBeCloseTo(100, 6);
    expect(Math.abs(kinetic(box) + box.potential - before - box.supplied)).toBeLessThan(0.4);
  });

  it('gives the same run every time', () => {
    const [a, b] = [createBox(spec()), createBox(spec())];
    advanceBox(a, 700, 3);
    for (let i = 0; i < 7; i++) advanceBox(b, 100, 3);
    expect(Array.from(a.x)).toEqual(Array.from(b.x));
  });

  it('holds up a lid with the weight that is on it', () => {
    // Hot enough, and with little enough attraction left, for pV = NkT to be near.
    const box = createBox(spec({ count: 50, width: 20, lid: 0.05, start: 4, gravity: 0, grip: 6 }));
    settle(box, 4, 200);
    let volume = 0;
    let heat = 0;
    for (let i = 0; i < 400; i++) {
      advanceBox(box, 50, 0);
      volume += (box.lid * 20) / 400;
      heat += kinetic(box) / 400;
    }
    expect((0.05 * volume) / heat).toBeGreaterThan(0.85);
    expect((0.05 * volume) / heat).toBeLessThan(1.15);
  });
});

describe('solid, liquid and gas', () => {
  const after = (temperature: number, seed: number) => {
    const run = steadyRun(spec({ count: 52, width: 14, height: 28, seed }), temperature);
    extendRun(run, 600, () => 0);
    const first = run.frames[0];
    const last = run.frames[599];
    const apart = (f: typeof first, i: number, j: number) => Math.hypot(f.x[i] - f.x[j], f.y[i] - f.y[j]);
    let had = 0;
    let kept = 0;
    let highest = 0;
    let neighbours = 0;
    for (let i = 0; i < 52; i++) {
      highest = Math.max(highest, last.y[i]);
      for (let j = i + 1; j < 52; j++) {
        if (apart(first, i, j) > 1.35) continue;
        had++;
        if (apart(last, i, j) < 1.35) kept++;
      }
    }
    for (const f of run.frames) neighbours += f.touching / 600;
    return { kept: kept / had, highest, neighbours };
  };

  it('a solid keeps its rows, a liquid flows, and a gas fills the box', () => {
    // Who is still next to whom, and not how far each has gone: a solid can slide along
    // the floor all in one piece. The particles never go the same way twice on two kinds
    // of computer, which differ in the last digit, so the limits stand well clear of forty
    // runs on each: kept 0.91 to 1 solid, 0.03 to 0.22 liquid, and a gas up to 22.9 or more.
    for (const seed of [3, 4, 5]) {
      const [solid, liquid, gas] = [0.14, 0.55, 1.6].map((temperature) => after(temperature, seed));
      expect(solid.kept).toBeGreaterThan(0.8);
      expect(liquid.kept).toBeLessThan(0.4);
      expect(solid.neighbours).toBeGreaterThan(4.3);
      expect(liquid.neighbours).toBeGreaterThan(3);
      expect(gas.neighbours).toBeLessThan(1.6);
      expect(gas.highest).toBeGreaterThan(18);
      expect(solid.highest).toBeLessThan(5);
    }
  });
});

describe('a run with a heater', () => {
  const box = spec({ count: 80, width: 20, height: 20 });

  it('pulls the particles apart as well as speeding them up', () => {
    const run = startRun(box, 0.2);
    extendRun(run, 1200, () => 2.5);
    const [a, b] = [run.frames[0], run.frames[1199]];
    expect(b.potential - a.potential).toBeGreaterThan(b.kinetic - a.kinetic);
    expect(b.kinetic).toBeGreaterThan(3 * a.kinetic);
    expect(b.kinetic + b.potential - a.kinetic - a.potential).toBeCloseTo(b.supplied, 0);
    // From the packed solid, still: the energy each began with is what was asked for.
    expect((a.kinetic + a.potential - run.still) / 80).toBeCloseTo(0.2, 1);
  });

  it('can be turned to cooling part of the way through, and they freeze again', () => {
    const run = startRun(box, 0.2);
    extendRun(run, 1001, () => 3);
    const half = run.frames[600];
    rewindRun(run, 600);
    expect(run.frames.length).toBe(601);
    extendRun(run, 1300, () => -3);
    expect(run.frames[600]).toBe(half);
    expect(run.frames[1199].touching).toBeGreaterThan(4.3);
    expect(half.touching).toBeLessThan(4.3);
  });

  it('goes on from where it was put back to exactly as it did before', () => {
    const run = startRun(box, 0.2);
    extendRun(run, 101, () => 3);
    rewindRun(run, 100);
    const [one] = [Array.from(run.frames[100].x)];
    extendRun(run, 140, () => 3);
    expect(Array.from(run.frames[100].x)).toEqual(one);
    expect(FRAME).toBeCloseTo(0.1, 12);
  });
});

describe('alongside a real substance', () => {
  const water = SUBSTANCE_BY_ID.get('water')!;

  it('is given more for every joule the substance has had', () => {
    let before = -Infinity;
    for (const at of [
      foundAt(water, -40),
      foundAt(water, -1),
      { temperature: 0, melted: 0.5, boiled: 0 },
      foundAt(water, 1),
      foundAt(water, 99),
      { temperature: 100, melted: 1, boiled: 0.5 },
      foundAt(water, 101),
      foundAt(water, 160),
    ]) {
      const now = bondsEach(water, at);
      expect(now).toBeGreaterThan(before);
      before = now;
    }
  });

  it('is packed while there is ice, touching while there is water, and apart once it is steam', () => {
    const run = heating({ substance: 'water', mass: 0.1, power: 500, start: -20, room: 20, lagging: 'perfect', programme: 'heat', slow: false, duration: 640 });
    const jar = startRun({ count: 80, width: 20, height: 20, lid: 0.1, grip: 3.5, gravity: 0.03, start: 0, seed: 5 }, bondsEach(water, foundAt(water, -20)));
    extendRun(jar, MATCHED + 1, matchedPower(run, 80));
    const near = (seconds: number) => {
      const k = Math.round((seconds / 640) * MATCHED);
      let sum = 0;
      for (let i = k - 20; i <= k; i++) sum += jar.frames[i].touching / 21;
      return sum;
    };
    expect(near(12)).toBeGreaterThan(4.3);
    expect(near(120)).toBeGreaterThan(3.4);
    expect(near(630)).toBeLessThan(2.2);
    expect(jar.frames[MATCHED].lid).toBeGreaterThan(3 * jar.frames[0].lid);
  });
});

it('counts touching neighbours', () => {
  const box = createBox(spec({ start: 0.0001 }));
  settle(box, 0.0001, 5);
  expect(touching(box)).toBeGreaterThan(4.5);
  expect(touching(box)).toBeLessThan(6);
});
