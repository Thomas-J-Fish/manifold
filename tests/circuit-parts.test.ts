import { describe, expect, it } from 'vitest';
import {
  advanceCircuit,
  availableReadings,
  buildNetlist,
  circuitSampleAt,
  createCircuitTrajectory,
  defaultValues,
  ELEMENT_SPECS,
  lampVoltage,
  ldrResistance,
  operatingPoint,
  readCircuit,
  staticResistance,
  wireResistance,
  type CircuitElement,
  type CircuitTrajectory,
  type CircuitWorld,
  type ElementKind,
  type ReadingKind,
} from '../src/core/physics/circuit';
import {
  FILAMENT_WORKING,
  filamentGlow,
  filamentLoses,
  filamentResistance,
  filamentSlope,
  filamentTemperature,
} from '../src/core/physics/filament';
import { analyseCircuit } from '../src/core/physics/analytic';
import { makeProject, makeTab } from '../src/core/defaults';
import { deserialiseProject, serialiseProject } from '../src/core/serialize';
import { columnOfFigures, written } from '../src/modes/circuitUnits';

/* The lamp that heats up, the parts a practical needs, and the running totals.
 * The lamp is held to published figures for tungsten and for real lamps; the
 * rest to closed forms. */

let counter = 0;
function element(kind: ElementKind, values: Record<string, number> = {}, over: Partial<CircuitElement> = {}): CircuitElement {
  counter += 1;
  return {
    id: `${kind}${counter}`,
    kind,
    x: 0,
    y: 0,
    orientation: 'h',
    reversed: kind === 'supply' || kind === 'cell' || kind === 'ac',
    label: `${kind}${counter}`,
    ...over,
    values: { ...defaultValues(kind), ...values },
  };
}
function loop(parts: CircuitElement[]): CircuitElement[] {
  const n = parts.length;
  return [
    ...parts.map((p, i) => ({ ...p, x: i, y: 0 })),
    element('wire', {}, { x: n, y: 0, orientation: 'v' }),
    ...parts.map((_, i) => element('wire', {}, { x: i, y: 1 })),
    element('wire', {}, { x: 0, y: 0, orientation: 'v' }),
  ];
}
const world = (elements: CircuitElement[], over: Partial<CircuitWorld> = {}): CircuitWorld => ({
  elements,
  temperature: 25,
  timestep: 0,
  ...over,
});
/** Current through and voltage across a part once everything has settled. */
function settled(w: CircuitWorld, id: string) {
  const netlist = buildNetlist(w);
  const state = operatingPoint(w, netlist);
  expect(state.converged).toBe(true);
  const i = netlist.active.findIndex((e) => e.id === id);
  return { v: state.elementVoltage[i], i: state.elementCurrent[i], kelvin: state.filament[i], blown: state.blown[i] };
}
function run(w: CircuitWorld, seconds: number): CircuitTrajectory {
  const traj = createCircuitTrajectory(w, seconds);
  advanceCircuit(traj, seconds, 1e9);
  expect(traj.failure).toBeNull();
  return traj;
}
const read = (traj: CircuitTrajectory, kind: ReadingKind, target: string, t: number): number =>
  readCircuit(traj, { id: '', kind, target, colour: '', visible: true }, circuitSampleAt(traj, t));

const SIX_VOLT = { resistance: 12, rating: 3, filament: 1 }; // √(3 × 12) = 6 V

describe('tungsten', () => {
  /* Resistivity relative to 300 K, from the table in PASCO's Stefan–Boltzmann
   * lamp manual (TD-8555). */
  const published: [number, number][] = [
    [300, 1], [500, 1.87], [800, 3.36], [1000, 4.41], [1500, 7.14], [2000, 10.03], [2500, 13.08], [3000, 16.29],
  ];

  it('is within 2.5% of its published resistivity from 300 K to 3000 K', () => {
    const f = { hot: 1, rated: 1 };
    for (const [kelvin, ratio] of published) {
      expect(filamentResistance(f, kelvin) / filamentResistance(f, 300) / ratio).toBeGreaterThan(0.975);
      expect(filamentResistance(f, kelvin) / filamentResistance(f, 300) / ratio).toBeLessThan(1.025);
    }
  });
});

describe('tungsten glowing', () => {
  it('radiates between 2000 K and 3000 K as its published emittance says', () => {
    // Langmuir's smoothed values of the total emittance, times T⁴.
    const emittance: [number, number][] = [[2000, 0.2785], [2500, 0.3407], [3000, 0.3941]];
    const published = (t: number, e: number) => e * t ** 4;
    for (const [t, e] of emittance) {
      const ours = filamentGlow(t, 298) / filamentGlow(2500, 298);
      const theirs = published(t, e) / published(2500, 0.3407);
      expect(ours / theirs).toBeGreaterThan(0.96);
      expect(ours / theirs).toBeLessThan(1.04);
    }
  });
});

describe('a filament lamp', () => {
  const lamp = (volts: number) => {
    const bulb = element('bulb', SIX_VOLT);
    return settled(world(loop([element('supply', { voltage: volts }), bulb])), bulb.id);
  };

  it('takes its rated power at its rated voltage, at its working temperature', () => {
    const { v, i, kelvin } = lamp(6);
    expect(v * i).toBeCloseTo(3, 6);
    expect(v / i).toBeCloseTo(12, 6);
    expect(kelvin).toBeCloseTo(FILAMENT_WORKING, 3);
  });

  it('has about a fourteenth of its hot resistance when cold', () => {
    const { v, i } = lamp(0.001);
    expect(12 / (v / i)).toBeGreaterThan(13);
    expect(12 / (v / i)).toBeLessThan(16);
  });

  it('settles where the electrical power is all lost again', () => {
    const f = { hot: 12, rated: 3 };
    for (const volts of [0.5, 2, 4, 6, 9, 12]) {
      const { v, i, kelvin } = lamp(volts);
      expect(filamentLoses(f, kelvin, 298.15) / (v * i)).toBeCloseTo(1, 9);
    }
  });

  it('draws a current that goes as V to the 0.55 to 0.6 once hot, as real lamps do', () => {
    // 0.55 is the lamp makers' rerating formula; 0.6 is measured in a teaching
    // laboratory. Neither was used to build the model.
    for (const [low, high] of [[3, 6], [4, 6], [6, 9]]) {
      const slope = Math.log(lamp(high).i / lamp(low).i) / Math.log(high / low);
      expect(slope).toBeGreaterThan(0.55);
      expect(slope).toBeLessThan(0.6);
    }
  });

  it('is the same both ways round', () => {
    expect(lamp(-4).i).toBeCloseTo(-lamp(4).i, 12);
  });

  it('shares a supply with a resistor where both agree on the current', () => {
    const bulb = element('bulb', SIX_VOLT);
    const r = element('resistor', { resistance: 10 });
    const w = world(loop([element('supply', { voltage: 9 }), r, bulb]));
    const a = settled(w, bulb.id);
    const b = settled(w, r.id);
    expect(a.i).toBeCloseTo(b.i, 10);
    expect(a.v + b.v).toBeCloseTo(9, 8);
  });

  it('starts with a rush of current that falls away as it warms', () => {
    const bulb = element('bulb', SIX_VOLT);
    const traj = run(world(loop([element('supply', { voltage: 6 }), bulb])), 2);
    expect(read(traj, 'current', bulb.id, 0) / 0.5).toBeGreaterThan(13);
    expect(read(traj, 'current', bulb.id, 2)).toBeCloseTo(0.5, 6);
    // Never cooler than the moment before.
    for (let k = 1; k < traj.count; k++) {
      expect(traj.filament[k * 2 + 1]).toBeGreaterThanOrEqual(traj.filament[(k - 1) * 2 + 1] - 1e-9);
    }
  });

  it('accounts for every joule: some warms the filament and the rest is given out', () => {
    // Fine steps, since the filament is stepped to first order in time.
    const f = { hot: 12, rated: 3 };
    let kelvin = 298.15;
    let given = 0;
    let taken = 0;
    const h = 1e-5;
    for (let t = 0; t < 0.3; t += h) {
      kelvin = filamentTemperature(f, 6, kelvin, h, 298.15);
      taken += (36 / filamentResistance(f, kelvin)) * h;
      given += filamentLoses(f, kelvin, 298.15) * h;
    }
    // Heat capacity × rise, with the capacity that reaches 2700 K in 0.1 s at 3 W.
    const stored = ((3 * 0.1) / (2700 - 298)) * (kelvin - 298.15);
    expect(taken - given).toBeCloseTo(stored, 6);
  });

  it('takes one long step to the same place as many short ones', () => {
    const f = { hot: 12, rated: 3 };
    const steady = filamentTemperature(f, 5, 298.15, Infinity, 298.15);
    expect(filamentTemperature(f, 5, 298.15, 3600, 298.15)).toBeCloseTo(steady, 1);
    let kelvin = 298.15;
    for (let i = 0; i < 4000; i++) kelvin = filamentTemperature(f, 5, kelvin, 1e-3, 298.15);
    expect(kelvin).toBeCloseTo(steady, 6);
  });

  it('knows its own slope, which is what the solver steers by', () => {
    const f = { hot: 12, rated: 3 };
    for (const h of [0.003, 0.1, Infinity]) {
      for (const v of [0.4, 3, 8]) {
        const current = (x: number) => x / filamentResistance(f, filamentTemperature(f, x, 900, h, 298.15));
        const numeric = (current(v + 1e-4) - current(v - 1e-4)) / 2e-4;
        const kelvin = filamentTemperature(f, v, 900, h, 298.15);
        expect(filamentSlope(f, v, kelvin, h, 298.15) / numeric).toBeCloseTo(1, 5);
      }
    }
  });

  it('glows steadily on the mains, where its temperature cannot keep up', () => {
    const bulb = element('bulb', { resistance: 529, rating: 100, filament: 1 });
    const traj = run(world(loop([element('ac', { amplitude: 325.27, frequency: 50 }), bulb])), 2);
    let dimmest = 1;
    for (let t = 1.9; t < 2; t += 0.0005) dimmest = Math.min(dimmest, read(traj, 'brightness', bulb.id, t));
    expect(dimmest).toBeGreaterThan(0.65);
    // 100 J a second, as printed on it.
    expect(read(traj, 'energy', bulb.id, 2) - read(traj, 'energy', bulb.id, 1)).toBeCloseTo(100, 0);
  });

  it('burns out when tungsten would melt, and stays out', () => {
    const bulb = element('bulb', SIX_VOLT);
    const w = world(loop([element('supply', { voltage: 12 }), bulb]));
    expect(run(w, 2).blewAt[1]).toBe(Infinity);
    const mains = element('cell', { emf: 20, internal: 0 });
    const traj = run(world(loop([mains, bulb])), 2);
    const at = traj.blewAt[1];
    expect(at).toBeLessThan(0.2);
    expect(Math.abs(read(traj, 'current', bulb.id, 1))).toBeLessThan(1e-9);
    // Dark afterwards, and bright just before.
    expect(read(traj, 'brightness', bulb.id, 1)).toBe(0);
    expect(read(traj, 'brightness', bulb.id, at - 0.002)).toBe(1);
    // The steady state cannot show it happening, so it says that it would.
    expect(settled(world(loop([mains, bulb])), bulb.id).blown).toBe(true);
  });

  it('keeps one resistance when its filament is switched off, as lamps used to', () => {
    const plain = element('bulb', { ...SIX_VOLT, filament: 0 });
    for (const volts of [1, 6]) {
      const { v, i } = settled(world(loop([element('supply', { voltage: volts }), plain])), plain.id);
      expect(v / i).toBeCloseTo(12, 9);
    }
  });

  it('says what is printed on it', () => {
    expect(lampVoltage(element('bulb', { resistance: 529, rating: 100 }))).toBeCloseTo(230, 9);
  });
});

describe('the other new parts', () => {
  it('an LDR falls by a factor of 5 for ten times the light, up to a megohm in the dark', () => {
    // γ = 0.7 between 10 and 100 lux is the figure on the GL5528 datasheet.
    expect(ldrResistance(10000, 0.7, 10)).toBeCloseTo(10000, 9);
    expect(ldrResistance(10000, 0.7, 10) / ldrResistance(10000, 0.7, 100)).toBeCloseTo(10 ** 0.7, 9);
    expect(ldrResistance(10000, 0.7, 0)).toBe(1e6);
    const ldr = element('ldr');
    const r = element('resistor', { resistance: 1000 });
    const w = (light: number) => world(loop([element('supply', { voltage: 6 }), ldr, r]), { light });
    expect(settled(w(10), r.id).v).toBeCloseTo((6 * 1000) / 11000, 8);
    expect(settled(w(1000), r.id).v).toBeGreaterThan(settled(w(10), r.id).v);
  });

  it('a variable resistor is a share of its most', () => {
    const vr = element('variable', { most: 40, setting: 25 });
    expect(settled(world(loop([element('supply', { voltage: 5 }), vr])), vr.id).i).toBeCloseTo(0.5, 9);
    const none = element('variable', { most: 40, setting: 0 });
    const r = element('resistor', { resistance: 10 });
    expect(settled(world(loop([element('supply', { voltage: 5 }), none, r])), r.id).i).toBeCloseTo(0.5, 4);
  });

  it('a wire’s resistance is ρL/A', () => {
    // Half a metre of 0.3 mm constantan: 49e-8 × 0.5 ÷ (π × 0.00015²).
    expect(wireResistance(50, 0.3, 49)).toBeCloseTo((49e-8 * 0.5) / (Math.PI * 0.00015 ** 2), 12);
    expect(wireResistance(100, 0.3, 49)).toBeCloseTo(2 * wireResistance(50, 0.3, 49), 12);
    expect(wireResistance(50, 0.6, 49)).toBeCloseTo(wireResistance(50, 0.3, 49) / 4, 12);
    const wire = element('testwire', { length: 80 });
    const { v, i } = settled(world(loop([element('supply', { voltage: 1.5 }), wire])), wire.id);
    expect(v / i).toBeCloseTo(wireResistance(80, 0.3, 49), 6);
  });

  it('a supply turned below zero drives the current backwards', () => {
    const r = element('resistor', { resistance: 10 });
    const at = (voltage: number) => settled(world(loop([element('supply', { voltage }), r])), r.id).i;
    expect(at(6)).toBeCloseTo(0.6, 9);
    expect(at(-6)).toBeCloseTo(-0.6, 9);
  });

  it('a supply given a time turns its own dial, evenly, both ways', () => {
    const r = element('resistor', { resistance: 10 });
    const traj = run(world(loop([element('supply', { voltage: 6, sweep: 20 }), r])), 40);
    const at: [number, number][] = [[0, 0], [2.5, 3], [5, 6], [10, 0], [15, -6], [20, 0], [25, 6]];
    for (const [t, v] of at) expect(read(traj, 'voltage', r.id, t)).toBeCloseTo(v, 6);
    // The steady state is the one for where the dial is set.
    expect(settled(world(loop([element('supply', { voltage: 6, sweep: 20 }), r])), r.id).v).toBeCloseTo(6, 9);
  });

  it('traces the diode’s curve when the supply is swept', () => {
    const d = element('diode');
    const r = element('resistor', { resistance: 10 });
    const traj = run(world(loop([element('supply', { voltage: 3, sweep: 10 }), r, d])), 10);
    // One way it passes the current the resistor allows, the other way nothing.
    expect(read(traj, 'current', d.id, 2.5)).toBeGreaterThan(0.2);
    expect(Math.abs(read(traj, 'current', d.id, 7.5))).toBeLessThan(1e-8);
    expect(read(traj, 'voltage', d.id, 7.5)).toBeCloseTo(-3, 6);
  });
});

describe('running totals', () => {
  it('Q = It and E = Pt', () => {
    const r = element('resistor', { resistance: 26.45 });
    const traj = run(world(loop([element('cell', { emf: 230, internal: 0 }), r])), 180);
    expect(read(traj, 'energy', r.id, 180)).toBeCloseTo(2000 * 180, 3);
    expect(read(traj, 'passed', r.id, 180)).toBeCloseTo((230 / 26.45) * 180, 6);
    // E = QV.
    expect(read(traj, 'energy', r.id, 90)).toBeCloseTo(read(traj, 'passed', r.id, 90) * 230, 4);
  });

  it('what the supply gives out is what the parts take in', () => {
    const supply = element('supply', { voltage: 6 });
    const bulb = element('bulb', SIX_VOLT);
    const r = element('resistor', { resistance: 4 });
    const traj = run(world(loop([supply, bulb, r])), 5);
    const given = -read(traj, 'energy', supply.id, 5);
    expect(given).toBeCloseTo(read(traj, 'energy', bulb.id, 5) + read(traj, 'energy', r.id, 5), 6);
  });

  it('half the energy that charges a capacitor is lost on the way', () => {
    const cell = element('cell', { emf: 6, internal: 0 });
    const r = element('resistor', { resistance: 1000 });
    const c = element('capacitor', { capacitance: 1e-3 });
    const traj = run(world(loop([cell, r, c])), 12);
    expect(read(traj, 'energy', c.id, 12)).toBeCloseTo(0.5 * 1e-3 * 36, 5);
    expect(read(traj, 'energy', r.id, 12)).toBeCloseTo(0.5 * 1e-3 * 36, 4);
  });
});

describe('the formulas beside the board', () => {
  const named = (w: CircuitWorld) => analyseCircuit(w, buildNetlist(w));

  it('knows a filament lamp is not a fixed resistance', () => {
    const lamp = named(world(loop([element('supply'), element('bulb', SIX_VOLT)])));
    expect(lamp.title).toBe('Filament lamp');
    expect(lamp.quantities.find((q) => /Fully lit/.test(q.label))?.value).toBeCloseTo(6, 9);
    expect(named(world(loop([element('supply'), element('bulb', { ...SIX_VOLT, filament: 0 })]))).title).toBe('Series circuit');
  });

  it('counts the new resistances in a potential divider', () => {
    const w = world(loop([element('supply', { voltage: 6 }), element('ldr'), element('variable', { most: 1000, setting: 50 })]), { light: 100 });
    const result = named(w);
    expect(result.title).toBe('Potential divider');
    expect(result.quantities[0].value).toBeCloseTo(ldrResistance(10000, 0.7, 100) + 500, 6);
  });
});

describe('a saved circuit', () => {
  /** What a file holding this comes back as. */
  const reopened = (circuits: Record<string, unknown>) => {
    const project = makeProject();
    const tab = makeTab('circuits', 'C');
    const file = JSON.parse(serialiseProject({ ...project, tabs: [tab], activeTabId: tab.id }));
    file.tabs[0].circuits = circuits;
    return deserialiseProject(JSON.stringify(file)).project.tabs[0].circuits;
  };
  const plain = (elements: unknown[], over = {}) => ({ world: { elements, temperature: 25, timestep: 0 }, readings: [], ...over });

  it('from before filaments heated up keeps the lamp it was saved with', () => {
    const old = { id: 'b', kind: 'bulb', x: 0, y: 0, orientation: 'h', reversed: false, values: { resistance: 12, rating: 3 }, label: 'L' };
    const back = reopened(plain([old]));
    expect(back.world.elements[0].values.filament).toBe(0);
    expect(back.world.light).toBe(500);
    expect(reopened(plain([{ ...old, values: { ...old.values, filament: 1 } }])).world.elements[0].values.filament).toBe(1);
  });

  it('from when names and values were one switch keeps both as that switch was', () => {
    expect(reopened(plain([], { showValues: false })).showNames).toBe(false);
    expect(reopened(plain([], { showValues: true })).showNames).toBe(true);
    expect(reopened(plain([], { showValues: false, showNames: true })).showNames).toBe(true);
  });

  it('brings back its dials and the readings taken, and drops what no longer refers to anything', () => {
    const lamp = element('bulb', SIX_VOLT, { id: 'lamp' });
    const back = reopened(
      plain([lamp], {
        readings: [{ id: 'v', kind: 'voltage', target: 'lamp', colour: '#fff', visible: true }],
        dials: [{ id: 'lamp.rating', min: 1, max: 5 }, { id: 'light', min: null, max: null }, { id: 'gone.rating', min: 0, max: 1 }],
        taken: [{ v: 2, other: 3 }, { v: 'two' }],
      }),
    );
    expect(back.dials.map((d) => d.id)).toEqual(['lamp.rating', 'light']);
    expect(back.dials[0]).toEqual({ id: 'lamp.rating', min: 1, max: 5 });
    expect(back.taken).toEqual([{ v: 2 }, {}]);
  });
});

describe('writing readings down', () => {
  it('uses the units a meter would', () => {
    const amps = { unit: 'A' };
    expect(written(0.5, amps)).toBe('0.5 A');
    expect(written(-0.301, amps)).toBe('−0.301 A');
    expect(written(0.0285, amps)).toBe('28.5 mA');
    expect(written(6e-12, amps)).toBe('0 A');
    expect(written(NaN, amps)).toBe('—');
    expect(written(2427, { unit: '°C', plain: true })).toBe('2,427 °C');
  });

  it('gives a column one number of decimal places', () => {
    expect(columnOfFigures([2.163, 1.082, 0.7211, 0.5408])).toEqual(['2.16', '1.08', '0.72', '0.54']);
    expect(columnOfFigures([-6, -0.5, 0, 0.5])).toEqual(['−6.0', '−0.5', '0.0', '0.5']);
    expect(columnOfFigures([10, 20, 100])).toEqual(['10', '20', '100']);
    expect(columnOfFigures([3358.2, 69.8])).toEqual(['3358', '70']);
    expect(columnOfFigures([0, 0])).toEqual(['0', '0']);
    expect(columnOfFigures([-1e-9, 0.5])).toEqual(['0.0', '0.5']);
    expect(columnOfFigures([-9e-7, 1e-7])).toEqual(['0', '0']);
  });
});

describe('every part', () => {
  it('has a resistance or says it has none, and readings that all come out as numbers', () => {
    for (const spec of ELEMENT_SPECS) {
      // A closed switch is a piece of wire to the solver, which has nothing to
      // say about it.
      if (spec.kind === 'wire' || spec.kind === 'ground' || spec.kind === 'switch') continue;
      const part = element(spec.kind);
      const parts = spec.kind === 'supply' || spec.kind === 'cell' || spec.kind === 'battery' || spec.kind === 'ac'
        ? [part, element('resistor')]
        : [element('supply'), part, element('resistor')];
      const traj = run(world(loop(parts), { light: 300 }), 0.05);
      expect(staticResistance(part, { temperature: 25 }, false)).not.toBe(0);
      for (const kind of availableReadings(spec.kind)) {
        expect(Number.isFinite(read(traj, kind, part.id, 0.05)), `${spec.kind} ${kind}`).toBe(true);
      }
    }
  });
});
