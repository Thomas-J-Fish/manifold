import { describe, expect, it } from 'vitest';
import { effortFor, gears, moments, swing, toBalance, type Beam } from '../src/core/physics/turning';
import { atRest, G, jetSpeed, LIQUID_BY_ID, pressureAt, release, restsAt, SOLIDS, upthrustAt, weightOf, type Block } from '../src/core/physics/fluids';
import { AU, CENTRE_BY_ID, circular, followOrbit, period } from '../src/core/physics/orbit';
import { FORCE_VIEWS } from '../src/core/physics/forceViews';
import { makeProject, makeTab } from '../src/core/defaults';
import { deserialiseProject, serialiseProject } from '../src/core/serialize';

/* Moments, pressure and orbits against Archimedes, Torricelli and Kepler. */

const beam = (over: Partial<Beam> = {}): Beam => ({ loads: [{ force: 4, at: -30 }, { force: 3, at: 40 }], weight: 0, middle: 0, half: 50, ...over });

describe('a beam', () => {
  it('has moments either way, and stays put when they are equal', () => {
    expect(moments(beam())).toEqual({ clockwise: 120, anticlockwise: 120 });
    expect(Math.max(...swing(beam(), 5).map(Math.abs))).toBe(0);
  });

  it('turns the way the bigger moment pushes, until it touches', () => {
    const right = swing(beam({ loads: [{ force: 4, at: -30 }, { force: 4, at: 40 }] }), 6);
    expect(right[50]).toBeGreaterThan(0);
    expect(right[600]).toBeCloseTo(13.75, 1);
    const left = swing(beam({ loads: [{ force: 4, at: -30 }, { force: 2, at: 40 }] }), 6);
    expect(left[600]).toBeCloseTo(-13.75, 1);
  });

  it('starts off as fast as moment over moment of inertia says', () => {
    const b = beam({ loads: [{ force: 9.8, at: 40 }], weight: 0 });
    // 1 kg at 0.4 m: a point, near enough, falling at g to begin with, so angle = gt²/2r.
    const angle = swing(b, 0.2)[10];
    expect(angle / ((0.5 * 9.8 * 0.1 ** 2 * 180) / (0.4 * Math.PI))).toBeGreaterThan(0.85);
    expect(angle / ((0.5 * 9.8 * 0.1 ** 2 * 180) / (0.4 * Math.PI))).toBeLessThan(1.1);
  });

  it('counts its own weight at its middle', () => {
    const b = beam({ loads: [{ force: 2, at: -20 }], weight: 1, middle: 40 });
    expect(moments(b)).toEqual({ clockwise: 40, anticlockwise: 40 });
    expect(toBalance(beam({ loads: [{ force: 4, at: -30 }] }), 40)).toBeCloseTo(3, 12);
    expect(toBalance(beam({ loads: [{ force: 4, at: -30 }] }), -40)).toBeNull();
  });
});

describe('levers and gears', () => {
  it('trade force for distance, and never gain work', () => {
    const effort = effortFor(600, 20, 120);
    expect(effort).toBeCloseTo(100, 12);
    expect(effort * 120).toBeCloseTo(600 * 20, 9);
  });

  it('pass on the same power, whatever is in between', () => {
    const [a, b] = gears({ teeth: [12, 36], speed: 0.6, moment: 5 });
    expect(b).toEqual({ speed: -0.6 / 3, moment: 15 });
    expect(Math.abs(a.speed * a.moment)).toBeCloseTo(Math.abs(b.speed * b.moment), 12);
    const [, , last] = gears({ teeth: [12, 17, 36], speed: 0.6, moment: 5 });
    expect(last.speed).toBeCloseTo(0.2, 12);
    expect(last.moment).toBeCloseTo(15, 12);
  });
});

describe('a liquid', () => {
  const block = (over: Partial<Block> = {}): Block => ({ side: 0.2, density: 650, liquid: 1000, deep: 1, ...over });

  it('presses by depth, density and gravity', () => {
    expect(pressureAt(10, 1000)).toBeCloseTo(98_000, 6);
    // Three quarters of a metre of mercury is about an atmosphere.
    expect(pressureAt(0.76, LIQUID_BY_ID.get('mercury')!.density) / 101_300).toBeCloseTo(1, 2);
    expect(jetSpeed(1.25)).toBeCloseTo(4.95, 2);
  });

  it('pushes up by the weight of what is pushed aside', () => {
    // Pressure below less pressure above, and nothing else, gives Archimedes.
    expect(upthrustAt(block(), 0.6)).toBeCloseTo(0.2 ** 3 * 1000 * G, 9);
    expect(upthrustAt(block(), 0.05)).toBeCloseTo(0.2 * 0.2 * 0.05 * 1000 * G, 9);
    expect(upthrustAt(block(), 0)).toBe(0);
  });

  it('floats what is lighter, as deep as its density says, and drops the rest', () => {
    for (const s of SOLIDS) {
      const b = block({ density: s.density });
      const path = release(b, 0.5, 20);
      expect(Math.abs(path[2000] - restsAt(b))).toBeLessThan(0.002);
      if (s.density < 1000) expect(upthrustAt(b, restsAt(b))).toBeCloseTo(weightOf(b), 6);
      else expect(path[2000]).toBe(1);
    }
    // Ice shows about a tenth in the sea.
    expect(restsAt(block({ density: 917, liquid: 1025 })) / 0.2).toBeCloseTo(0.895, 2);
  });

  it('says once that it has settled, and does not take it back', () => {
    for (const s of SOLIDS)
      for (const from of [0, 0.3, 0.6]) {
        const b = block({ density: s.density });
        const path = release(b, from, 20);
        const still = Array.from(path, (_, i) => atRest(b, path, i));
        const first = still.indexOf(true);
        expect(first).toBeGreaterThan(0);
        expect(still.slice(first).every(Boolean)).toBe(true);
      }
  });
});

describe('an orbit', () => {
  const earth = CENTRE_BY_ID.get('earth')!;
  const sun = CENTRE_BY_ID.get('sun')!;

  it('has the speed and the time that real ones have', () => {
    expect(circular(earth, 6790)).toBeCloseTo(7.66, 1);
    expect(period(earth, 6790) / 60).toBeCloseTo(92.8, 0);
    expect(period(earth, 42_164) / 3600).toBeCloseTo(23.93, 1);
    expect(period(earth, 384_400) / 86_400).toBeCloseTo(27.4, 0);
    expect(circular(sun, AU)).toBeCloseTo(29.8, 1);
    expect(period(sun, 5.203 * AU) / 31_557_600).toBeCloseTo(11.86, 1);
  });

  it('goes round in a circle at the right speed, and comes back', () => {
    const o = followOrbit(1, 3, 0.1);
    for (let i = 0; i < o.x.length; i++) expect(Math.abs(Math.hypot(o.x[i], o.y[i]) - 1)).toBeLessThan(1e-4);
    expect(o.x[1200]).toBeCloseTo(0, 2);
    expect(o.y[1200]).toBeCloseTo(1, 3);
    expect(o.end).toBe('round');
  });

  it('is an ellipse at another speed: Kepler’s second and third laws', () => {
    const speed = 0.8;
    const o = followOrbit(speed, 2, 0.05);
    // From the energy: half the long axis is 1 / (2 − v²), and one lap takes that to the 3/2.
    const a = 1 / (2 - speed ** 2);
    const lap = a ** 1.5;
    const back = Math.round(lap / o.dt);
    expect(Math.hypot(o.x[back], o.y[back] - 1)).toBeLessThan(0.03);
    expect(Math.min(...Array.from(o.x, (x, i) => Math.hypot(x, o.y[i])))).toBeCloseTo(2 * a - 1, 3);
    // Equal areas in equal times.
    const sweep = (i: number) => o.x[i] * o.vy[i] - o.y[i] * o.vx[i];
    for (const i of [0, 90, 200, 333]) expect(sweep(i)).toBeCloseTo(sweep(0), 6);
  });

  it('hits when it is far too slow and never returns when it is far too fast', () => {
    expect(followOrbit(0.3, 2, 0.25).end).toBe('crash');
    const away = followOrbit(1.45, 5, 0.2);
    expect(away.end).toBe('away');
    expect(Math.hypot(away.x[2000], away.y[2000])).toBeGreaterThan(8);
  });
});

describe('a saved scene', () => {
  it('comes back as it was, and starts every setting inside its own range', () => {
    const tab = makeTab('forces', 'F');
    tab.forces.view = 'float';
    tab.forces.choices = { ...tab.forces.choices, 'float.solid': 'gold' };
    const back = deserialiseProject(serialiseProject({ ...makeProject(), tabs: [tab], activeTabId: tab.id })).project.tabs[0].forces;
    expect(back).toEqual(tab.forces);
    for (const v of FORCE_VIEWS) {
      for (const s of v.values) expect(s.default >= s.min && s.default <= s.max).toBe(true);
      for (const c of v.choices) expect(c.options.map((o) => o.value)).toContain(c.default);
    }
  });
});
