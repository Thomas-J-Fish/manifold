import { describe, expect, it } from 'vitest';
import {
  at,
  BAR,
  bandFlux,
  COIL,
  coilNumbers,
  contact,
  defaultChoices,
  defaultSettings,
  gridNumbers,
  machineDial,
  MACHINES,
  magnetAt,
  runCoil,
  runInduction,
  runSpeaker,
  runTransformer,
  settingsShown,
  speakerNumbers,
  transformerNumbers,
  wireState,
  type MachineRun,
  type MachineView,
  type Settings,
} from '../src/core/physics/machines';

import { makeProject, makeTab } from '../src/core/defaults';
import { deserialiseProject, serialiseProject } from '../src/core/serialize';

/* Motors, generators, transformers and the rest, against BIl, Faraday's law and
 * the conservation of energy. */

const set = (view: MachineView, values: Record<string, number> = {}, choices: Record<string, string> = {}): Settings => ({
  view,
  values: { ...defaultSettings(), ...Object.fromEntries(Object.entries(values).map(([k, v]) => [`${view}.${k}`, v])) },
  choices: { ...defaultChoices(), ...Object.fromEntries(Object.entries(choices).map(([k, v]) => [`${view}.${k}`, v])) },
});
const list = (run: MachineRun, id: string) => run.series.find((s) => s.id === id)!.values;
const integral = (run: MachineRun, f: (i: number) => number, from = 0) => {
  const h = run.times[1] - run.times[0];
  let total = 0;
  for (let i = Math.round(from / h); i < run.times.length - 1; i++) total += ((f(i) + f(i + 1)) * h) / 2;
  return total;
};

describe('a wire in a field', () => {
  it('is pushed by BIl, less as it is turned towards the field, and not at all along it', () => {
    const at90 = Math.abs(wireState(set('wire', { field: 200, current: 3, length: 5 })).force);
    expect(at90).toBeCloseTo(0.2 * 3 * 0.05, 12);
    expect(Math.abs(wireState(set('wire', { field: 200, current: 3, length: 5, angle: 30 })).force)).toBeCloseTo(at90 / 2, 12);
    expect(wireState(set('wire', { angle: 0 })).force).toBeCloseTo(0, 12);
  });

  it('goes the way the left hand says: field down, current away, push to the left', () => {
    expect(wireState(set('wire')).force).toBeLessThan(0);
    expect(wireState(set('wire', {}, { current: 'out' })).force).toBeGreaterThan(0);
    expect(wireState(set('wire', {}, { field: 'bottom' })).force).toBeGreaterThan(0);
    expect(wireState(set('wire', {}, { current: 'out', field: 'bottom' })).force).toBeLessThan(0);
  });

  it('hangs where BIl = mg tan θ', () => {
    const w = wireState(set('wire', { mass: 5 }));
    expect(Math.tan(w.swing)).toBeCloseTo(w.force / (0.005 * 9.81), 12);
  });
});

describe('the motor', () => {
  it('keeps turning one way through a split ring, and settles down', () => {
    const run = runCoil(set('coil'), 6);
    const speed = list(run, 'speed');
    expect(at(run, 'angle', 6)).toBeGreaterThan(4 * Math.PI);
    expect(speed[speed.length - 1]).toBeGreaterThan(0.5);
    expect(Math.min(...list(run, 'turning'))).toBeGreaterThan(-1);
  });

  it('turns the other way with the battery, or the magnets, the other way round', () => {
    expect(at(runCoil(set('coil', { voltage: -3 }), 2), 'angle', 2)).toBeLessThan(-3);
  });

  it('only rocks to and fro and stops through slip rings, standing across the field', () => {
    const run = runCoil(set('coil', { load: 0.5 }, { contacts: 'slip' }), 20);
    expect(Math.cos(at(run, 'angle', 20))).toBeCloseTo(0, 0);
    expect(Math.abs(at(run, 'speed', 20))).toBeLessThan(0.05);
  });

  it('spends what it takes from the battery: heat, load, friction and its own spin', () => {
    const s = set('coil', { load: 2 });
    const run = runCoil(s, 5);
    const w = list(run, 'speed').map((v) => 2 * Math.PI * v);
    const a = list(run, 'angle');
    const i = list(run, 'current');
    const taken = integral(run, (k) => contact(true, a[k]) * 3 * i[k]);
    const heat = integral(run, (k) => i[k] ** 2 * coilNumbers(s).resistance);
    const load = integral(run, (k) => 0.002 * Math.abs(w[k]));
    const friction = integral(run, (k) => 2e-5 * w[k] ** 2);
    const spin = 0.5 * 1.5e-4 * w[w.length - 1] ** 2;
    expect((heat + load + friction + spin) / taken).toBeCloseTo(1, 1);
  });

  it('will not start against too much load', () => {
    const run = runCoil(set('coil', { load: 20, voltage: 1 }), 2);
    expect(at(run, 'angle', 2)).toBeCloseTo(0, 2);
  });
});

describe('the generator', () => {
  const made = (values: Record<string, number>, contacts: string) =>
    runCoil(set('coil', values, { drive: 'generator', contacts }), 2);

  it('makes NBAω at its best', () => {
    const s = set('coil', { speed: 2 }, { drive: 'generator', contacts: 'slip' });
    const run = runCoil(s, 2);
    // 50 turns × 0.2 T × 20 cm², at 2 turns a second.
    expect(coilNumbers(s).linkage).toBeCloseTo(0.02, 12);
    expect(Math.max(...list(run, 'output'))).toBeCloseTo(0.02 * 4 * Math.PI, 4);
  });

  it('gives ac through slip rings and dc through a split ring', () => {
    const ac = list(made({ speed: 1 }, 'slip'), 'output');
    expect(Math.min(...ac)).toBeCloseTo(-Math.max(...ac), 4);
    const dc = list(made({ speed: 1 }, 'split'), 'output');
    expect(Math.min(...dc)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...dc)).toBeCloseTo(Math.max(...ac), 4);
  });

  it('turned twice as fast gives twice the voltage, twice as often', () => {
    const slow = made({ speed: 1 }, 'slip');
    const fast = made({ speed: 2 }, 'slip');
    for (const t of [0.1, 0.3, 0.55]) expect(at(fast, 'output', t / 2)).toBeCloseTo(2 * at(slow, 'output', t), 4);
  });

  it('is minus the rate its flux changes, and hardest to turn when it gives most', () => {
    const run = made({ speed: 1 }, 'slip');
    for (const t of [0.12, 0.4, 0.8]) {
      const slope = (at(run, 'flux', t + 0.002) - at(run, 'flux', t - 0.002)) / 0.004;
      expect(at(run, 'output', t)).toBeCloseTo(slope / 1000, 3);
      const power = at(run, 'output', t) * at(run, 'current', t);
      expect((-at(run, 'turning', t) / 1000) * 2 * Math.PI).toBeCloseTo(power, 5);
    }
  });
});

describe('a magnet and a coil', () => {
  it('has the most flux through it with the magnet in the middle, and nearly all of the magnet’s', () => {
    const pole = 1e-4;
    expect(bandFlux(0, pole)).toBeGreaterThan(bandFlux(0.02, pole));
    expect(bandFlux(0, pole)).toBeCloseTo(bandFlux(0, pole), 12);
    expect(bandFlux(0.03, pole)).toBeCloseTo(bandFlux(-0.03, pole), 12);
    // The solid angle of each pole, done directly, turn by turn.
    const turnBy = (z: number) => {
      let total = 0;
      for (let k = 0; k < 2000; k++) {
        const s = -COIL.length / 2 + ((k + 0.5) / 2000) * COIL.length - z;
        const share = (d: number) => d / Math.hypot(d, COIL.radius);
        total += (pole / 2) * (share(s + BAR.length / 2) - share(s - BAR.length / 2));
      }
      return total / 2000;
    };
    for (const z of [0, 0.02, 0.05, 0.1]) expect(bandFlux(z, pole) / turnBy(z)).toBeCloseTo(1, 5);
  });

  it('makes no voltage while nothing moves, however strong the magnet', () => {
    const run = runInduction(set('induce', { strength: 1300 }, { motion: 'still' }), 3);
    expect(Math.max(...list(run, 'voltage').map(Math.abs))).toBeLessThan(1e-9);
    expect(at(run, 'flux', 1)).toBeGreaterThan(0);
  });

  it('adds up to N times the change in flux, however fast it goes in', () => {
    for (const speed of [15, 60]) {
      const s = set('induce', { speed }, { motion: 'in' });
      const run = runInduction(s, 3);
      const total = integral(run, (i) => list(run, 'voltage')[i] / 1000);
      const change = (at(run, 'flux', 3) - at(run, 'flux', 0)) / 1e6;
      expect(total / (-200 * change)).toBeCloseTo(1, 2);
    }
  });

  it('is in proportion to the speed, and to the turns', () => {
    const peak = (values: Record<string, number>) => Math.max(...list(runInduction(set('induce', values, { motion: 'through' }), 3), 'voltage').map(Math.abs));
    expect(peak({ speed: 40 }) / peak({ speed: 20 })).toBeCloseTo(2, 1);
    expect(peak({ turns: 400 }) / peak({ turns: 200 })).toBeCloseTo(2, 6);
  });

  it('turns over when the magnet is turned round, and as it comes out again', () => {
    const through = runInduction(set('induce', {}, { motion: 'through' }), 3);
    const other = runInduction(set('induce', {}, { motion: 'through', leading: 'south' }), 3);
    expect(at(other, 'voltage', 0.6)).toBeCloseTo(-at(through, 'voltage', 0.6), 9);
    const middle = 0.2 + 0.11 / 0.2;
    expect(at(through, 'voltage', middle - 0.15) * at(through, 'voltage', middle + 0.15)).toBeLessThan(0);
  });

  it('always pushes back, and the work done against that is the heat in the circuit', () => {
    const s = set('induce', {}, { motion: 'shake' });
    const run = runInduction(s, 3);
    for (const t of [0.3, 0.7, 1.1, 1.9, 2.4]) {
      const v = (magnetAt(s, t + 1e-4) - magnetAt(s, t - 1e-4)) / 2e-4;
      const power = (at(run, 'push', t) / 1000) * v;
      expect(power).toBeLessThanOrEqual(0);
      const heat = (at(run, 'current', t) / 1000) ** 2 * 20;
      if (heat > 1e-7) expect(-power / heat).toBeCloseTo(1, 1);
    }
    const broken = runInduction(set('induce', {}, { circuit: 'open' }), 3);
    expect(Math.max(...list(broken, 'push').map(Math.abs))).toBe(0);
    expect(Math.max(...list(broken, 'voltage'))).toBeGreaterThan(1);
  });

  it('a changing electromagnet does as well as a moving magnet: once on, once off, and nothing between', () => {
    const run = runInduction(set('induce', {}, { source: 'electromagnet' }), 3);
    expect(Math.abs(at(run, 'voltage', 1.8))).toBeLessThan(0.01 * Math.abs(at(run, 'voltage', 0.55)));
    expect(at(run, 'voltage', 0.55) * at(run, 'voltage', 2.05)).toBeLessThan(0);
  });
});

describe('the loudspeaker and the microphone', () => {
  it('pushes the coil with BIl, and moves F/k when the note is low', () => {
    const { wire, factor, reach } = speakerNumbers(set('speaker', { frequency: 1, current: 0.5, field: 800, turns: 50 }));
    expect(wire).toBeCloseTo(50 * 2 * Math.PI * 0.0125, 12);
    expect(factor).toBeCloseTo(0.8 * wire, 12);
    expect(reach).toBeCloseTo((factor * 0.5) / 1200, 6);
  });

  it('moves at the frequency of the current', () => {
    const run = runSpeaker(set('speaker', { frequency: 250 }), 0.02);
    expect(at(run, 'moved', 0.003)).toBeCloseTo(at(run, 'moved', 0.007), 3);
  });

  it('as a microphone makes Blv, most when the cone is moving fastest', () => {
    const s = set('speaker', { frequency: 200, movement: 20 }, { job: 'microphone' });
    const run = runSpeaker(s, 0.02);
    const { factor } = speakerNumbers(s);
    expect(Math.max(...list(run, 'voltage'))).toBeCloseTo(1000 * factor * 20e-6 * 2 * Math.PI * 200, 3);
    expect(at(run, 'moved', 0.005)).toBeCloseTo(0, 3);
    expect(Math.abs(at(run, 'voltage', 0.005))).toBeCloseTo(Math.max(...list(run, 'voltage')), 1);
  });
});

describe('the transformer', () => {
  it('steps the voltage by the ratio of the turns, up or down', () => {
    for (const [n1, n2] of [[400, 200], [400, 800], [500, 500]]) {
      const t = transformerNumbers(set('transformer', { primary: n1, secondary: n2, load: 100 }));
      expect(t.voltsIn).toBeCloseTo(12, 1);
      expect(t.voltsOut / t.voltsIn / (n2 / n1)).toBeGreaterThan(0.95);
      expect(t.voltsOut / t.voltsIn / (n2 / n1)).toBeLessThan(1.001);
    }
  });

  it('gives out nearly the power it takes in, and never more', () => {
    const t = transformerNumbers(set('transformer'));
    expect(t.powerOut / t.powerIn).toBeGreaterThan(0.93);
    expect(t.powerOut / t.powerIn).toBeLessThan(1);
    // V₁I₁ = V₂I₂, near enough.
    expect((t.voltsOut * t.ampsOut) / (t.voltsIn * t.ampsIn)).toBeGreaterThan(0.93);
  });

  it('gives nothing from a steady supply but one short pulse as it is switched on', () => {
    const s = set('transformer', {}, { supply: 'dc' });
    const run = runTransformer(s, 0.4);
    expect(Math.max(...list(run, 'out'))).toBeGreaterThan(4);
    expect(Math.abs(at(run, 'out', 0.35))).toBeLessThan(1e-3);
    expect(transformerNumbers(s).powerOut).toBeLessThan(1e-3);
    // And the first coil is then only a wire across the supply.
    expect(at(run, 'first', 0.39)).toBeCloseTo(12 / 0.2, 1);
  });

  it('runs steadily from the first moment, with no lopsided start', () => {
    const run = runTransformer(set('transformer'), 0.08);
    expect(at(run, 'flux', 0.01)).toBeCloseTo(-at(run, 'flux', 0.02), 2);
    expect(at(run, 'out', 0.005)).toBeCloseTo(at(run, 'out', 0.065), 1);
  });
});

describe('the grid', () => {
  it('wastes I²R, and sixteen times less for every four times the voltage', () => {
    const low = gridNumbers(set('grid', { line: 100, power: 5 }));
    const high = gridNumbers(set('grid', { line: 400, power: 5 }));
    expect(high.wasted).toBeCloseTo((high.amps ** 2 * 5) / 1e6, 12);
    expect(low.wasted / high.wasted).toBeCloseTo(16, 0);
    expect(high.generated).toBeCloseTo(high.wasted + high.delivered, 9);
    expect(high.delivered).toBeCloseTo(5, 6);
  });

  it('cannot be done at all below a certain voltage', () => {
    expect(gridNumbers(set('grid', { line: 25, power: 100, cables: 5 })).impossible).toBe(true);
    expect(gridNumbers(set('grid', { line: 400, power: 100, cables: 5 })).impossible).toBe(false);
  });
});

describe('settings', () => {
  it('are shown only when they mean something', () => {
    const keys = (s: Settings) => settingsShown(s).map((v) => v.key);
    expect(keys(set('coil'))).toContain('voltage');
    expect(keys(set('coil', {}, { drive: 'generator' }))).not.toContain('voltage');
    expect(keys(set('induce'))).not.toContain('place');
    expect(keys(set('induce', {}, { motion: 'still' }))).toContain('place');
  });

  it('have dials, for the machine on show and no other', () => {
    const s = set('grid');
    expect(machineDial(s, 'grid.line')?.set(100)['grid.line']).toBe(100);
    expect(machineDial(s, 'coil.turns')).toBeNull();
  });

  it('all have defaults inside their ranges', () => {
    for (const m of MACHINES) {
      for (const v of m.values) {
        expect(v.default).toBeGreaterThanOrEqual(v.min);
        expect(v.default).toBeLessThanOrEqual(v.max);
      }
      for (const c of m.choices) expect(c.options.map((o) => o.value)).toContain(c.default);
    }
  });
});

describe('a saved machine', () => {
  const reopened = (machines: unknown) => {
    const tab = makeTab('machines', 'M');
    const file = JSON.parse(serialiseProject({ ...makeProject(), tabs: [tab], activeTabId: tab.id }));
    file.tabs[0].machines = machines;
    return deserialiseProject(JSON.stringify(file)).project.tabs[0].machines;
  };

  it('comes back as it was', () => {
    const { machines } = makeTab('machines');
    machines.view = 'transformer';
    machines.values = { ...machines.values, 'transformer.primary': 700 };
    machines.choices = { ...machines.choices, 'transformer.supply': 'dc' };
    expect(reopened(machines)).toEqual(machines);
  });

  it('can be written with only the settings that differ', () => {
    const back = reopened({ view: 'grid', values: { 'grid.line': 100 }, choices: { 'coil.drive': 'steam' }, dials: [{ id: 'grid.line' }, { id: 'grid.nothing' }] });
    expect(back.view).toBe('grid');
    expect(back.values['grid.line']).toBe(100);
    expect(back.values['grid.power']).toBe(20);
    expect(back.choices['coil.drive']).toBe('motor');
    expect(back.dials.map((d) => d.id)).toEqual(['grid.line']);
  });
});
