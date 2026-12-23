import { describe, expect, it } from 'vitest';
import { CELL, ripple, runTank, shaken, startTank, TANK, type Tank, type TankSpec } from '../src/core/physics/ripples';
import { RIPPLE_VIEWS } from '../src/core/physics/rippleViews';
import { makeProject, makeTab } from '../src/core/defaults';
import { deserialiseProject, serialiseProject } from '../src/core/serialize';

/* The ripple tank against the known speed of water waves, Snell's law and the
 * law of reflection; and particles that go nowhere. */

const spec = (over: Partial<TankSpec> = {}): TankSpec => ({ dipper: 'straight', obstacle: 'none', frequency: 8, depth: 8, shallow: 1.5, gap: 3, slant: 0, ...over });

/** Where the surface comes up through its own level along a line, in centimetres from its start. */
function crossings(tank: Tank, from: [number, number], way: [number, number], length: number): number[] {
  const at = (s: number) => {
    const i = Math.floor((from[0] + s * way[0]) / CELL);
    const j = Math.floor((from[1] + s * way[1]) / CELL);
    return tank.now[j * tank.nx + i];
  };
  const out: number[] = [];
  for (let s = 0; s < length; s += 0.02) if (at(s) <= 0 && at(s + 0.02) > 0) out.push(s);
  return out;
}

describe('the speed of ripples', () => {
  it('is that of shallow water when they are long', () => {
    // √(g d), for waves many times longer than the water is deep.
    expect(ripple(0.5, 0.005).speed).toBeCloseTo(Math.sqrt(9.81 * 0.005), 2);
  });

  it('is that of deep water when they are neither long nor tiny', () => {
    // g / 2πf, with the skin of the water adding a little.
    expect(ripple(3, 1).speed / (9.81 / (2 * Math.PI * 3))).toBeGreaterThan(0.99);
    expect(ripple(3, 1).speed / (9.81 / (2 * Math.PI * 3))).toBeLessThan(1.05);
    // The slowest there is on deep water: 23 cm/s, at 1.7 cm.
    const speeds = Array.from({ length: 60 }, (_, i) => ripple(5 + 0.5 * i, 1));
    const slowest = speeds.reduce((a, b) => (a.speed < b.speed ? a : b));
    expect(slowest.speed).toBeCloseTo(0.231, 2);
    expect(slowest.wavelength).toBeCloseTo(0.017, 2);
  });
});

describe('the tank', () => {
  it('has crests the right distance apart', () => {
    const tank = startTank(spec());
    runTank(tank, 3);
    const c = crossings(tank, [6, 12], [1, 0], 25);
    const apart = (c[c.length - 1] - c[0]) / (c.length - 1);
    expect(Math.abs(apart / (100 * ripple(8, 0.008).wavelength) - 1)).toBeLessThan(0.02);
  });

  it('shortens them over shallow water, and keeps the frequency', () => {
    const tank = startTank(spec({ obstacle: 'shallow' }));
    runTank(tank, 4);
    const c = crossings(tank, [18, 12], [1, 0], 14);
    const apart = (c[c.length - 1] - c[0]) / (c.length - 1);
    expect(Math.abs(apart / (100 * ripple(8, 0.0015).wavelength) - 1)).toBeLessThan(0.03);
    expect(ripple(8, 0.0015).wavelength).toBeLessThan(0.7 * ripple(8, 0.008).wavelength);
  });

  it('bends them by the ratio of the speeds', () => {
    const slant = 30;
    const tank = startTank(spec({ obstacle: 'shallow', slant, frequency: 10 }));
    runTank(tank, 4);
    const [deep, low] = [ripple(10, 0.008).speed, ripple(10, 0.0015).speed];
    // The way the bent waves go, down from straight across.
    const bend = slant - (Math.asin((Math.sin((slant * Math.PI) / 180) * low) / deep) * 180) / Math.PI;
    const way: [number, number] = [Math.cos((bend * Math.PI) / 180), Math.sin((bend * Math.PI) / 180)];
    // Crests are furthest apart square on, so the spacing along the right line is the wavelength.
    const spacing = (w: [number, number]) => {
      const c = crossings(tank, [22, 11], w, 9);
      return (c[c.length - 1] - c[0]) / (c.length - 1);
    };
    expect(Math.abs(spacing(way) / (100 * ripple(10, 0.0015).wavelength) - 1)).toBeLessThan(0.04);
    // Along the crests nothing changes.
    const heights = Array.from({ length: 30 }, (_, i) => {
      const s = -2 + i * 0.13;
      return tank.now[Math.floor((12 + s * way[0]) / CELL) * tank.nx + Math.floor((25 - s * way[1]) / CELL)];
    });
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(0.45);
  });

  it('spreads them behind a narrow gap and not behind a wide one', () => {
    const side = (gap: number) => {
      const tank = startTank(spec({ obstacle: 'gap', gap }));
      const most = [18, 12].map(() => 0);
      for (let k = 0; k < 60; k++) {
        runTank(tank, 3 + k / 400);
        [18, 12].forEach((y, n) => {
          most[n] = Math.max(most[n], Math.abs(tank.now[Math.floor(y / CELL) * tank.nx + Math.floor(24 / CELL)]));
        });
      }
      return most[0] / most[1];
    };
    expect(side(1.5)).toBeGreaterThan(0.55);
    expect(side(6)).toBeLessThan(0.35);
  });

  it('lets nothing through a barrier', () => {
    const tank = startTank(spec({ obstacle: 'wall' }));
    runTank(tank, 3);
    let most = 0;
    for (let j = 0; j < tank.ny; j++) for (let i = Math.ceil(19 / CELL); i < TANK.width / CELL; i++) most = Math.max(most, Math.abs(tank.now[j * tank.nx + i]));
    expect(most).toBe(0);
  });

  it('stays bounded, and is the same however it is run', () => {
    const [a, b] = [startTank(spec({ dipper: 'two' })), startTank(spec({ dipper: 'two' }))];
    runTank(a, 5);
    for (let k = 1; k <= 50; k++) runTank(b, k / 10);
    expect(Math.max(...a.now)).toBeLessThan(2.5);
    expect(Array.from(a.now.slice(0, 4000))).toEqual(Array.from(b.now.slice(0, 4000)));
  });
});

describe('particles in a wave', () => {
  const wave = { size: 0.8, wavelength: 10, frequency: 0.5 };
  it('come back to where they were, having gone the right way', () => {
    for (const kind of ['sound', 'rope', 'water'] as const) {
      const places = Array.from({ length: 41 }, (_, i) => shaken(kind, 7, 0, i / 20, wave));
      const mean = (key: 'x' | 'y') => places.slice(0, 40).reduce((sum, p) => sum + p[key], 0) / 40;
      expect(mean('x')).toBeCloseTo(7, 9);
      expect(mean('y')).toBeCloseTo(0, 9);
      const across = Math.max(...places.map((p) => Math.abs(p.x - 7)));
      const up = Math.max(...places.map((p) => Math.abs(p.y)));
      if (kind === 'sound') expect([across > 0.79, up]).toEqual([true, 0]);
      if (kind === 'rope') expect([across, up > 0.79]).toEqual([0, true]);
      if (kind === 'water') for (const p of places) expect(Math.hypot(p.x - 7, p.y)).toBeCloseTo(0.8, 9);
    }
  });
});

describe('water at the surface', () => {
  it('goes forwards at the crest and back in the trough', () => {
    const wave = { size: 0.8, wavelength: 10, frequency: 0.5 };
    const at = (t: number) => shaken('water', 7, 0, t, wave);
    for (let t = 0; t < 2; t += 0.05) {
      const forwards = at(t + 1e-4).x - at(t - 1e-4).x;
      if (at(t).y > 0.4) expect(forwards).toBeGreaterThan(0);
      if (at(t).y < -0.4) expect(forwards).toBeLessThan(0);
    }
  });
});

describe('a saved tank', () => {
  it('comes back as it was, and starts every setting inside its own range', () => {
    const tab = makeTab('ripples', 'R');
    tab.ripples.choices = { ...tab.ripples.choices, 'tank.obstacle': 'gap' };
    tab.ripples.taken = [{ frequency: 8, wavelength: 3.1 }];
    const back = deserialiseProject(serialiseProject({ ...makeProject(), tabs: [tab], activeTabId: tab.id })).project.tabs[0].ripples;
    expect(back).toEqual(tab.ripples);
    for (const v of RIPPLE_VIEWS) for (const s of v.values) expect(s.default >= s.min && s.default <= s.max).toBe(true);
  });
});
