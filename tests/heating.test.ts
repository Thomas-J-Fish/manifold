import { describe, expect, it } from 'vitest';
import {
  balance,
  CELLS,
  conditionOf,
  energyOf,
  FILMS,
  foundAt,
  heating,
  HOLDS,
  ROOM,
  sampleAt,
  steadyFlow,
  STEFAN,
  SUBSTANCES,
  SUBSTANCE_BY_ID,
  surface,
  throughWall,
  WALL_BY_ID,
  YEAR,
  type BalanceSetup,
  type HeatingSetup,
  type WallSetup,
} from '../src/core/physics/heating';
import { HEAT_VIEWS } from '../src/core/physics/heatViews';
import { makeProject, makeTab } from '../src/core/defaults';
import { deserialiseProject, serialiseProject } from '../src/core/serialize';

/* Heating real things against mcΔθ, mL and Newton's cooling; walls against the
 * steady flow; and the Earth against the published one-layer model. */

const setup = (over: Partial<HeatingSetup> = {}): HeatingSetup => ({ substance: 'water', mass: 1, power: 1000, start: -20, room: 20, lagging: 'perfect', programme: 'heat', slow: false, duration: 3200, ...over });
const at = (run: ReturnType<typeof heating>, key: 'temperature' | 'melted' | 'boiled' | 'supplied' | 'lost', t: number) => sampleAt(run[key], t, run.setup.duration);

describe('the state something is in', () => {
  it('and the energy in it are two ways of saying one thing', () => {
    for (const s of SUBSTANCES) {
      for (const energy of [-90_000, -5_000, 1_000, 90_000, 300_000, 500_000, 900_000, 3_400_000]) {
        const c = conditionOf(s, energy);
        expect(energyOf(s, c)).toBeCloseTo(energy, 3);
      }
    }
  });

  it('is what a data book says it is', () => {
    const water = SUBSTANCE_BY_ID.get('water')!;
    expect(foundAt(water, 20)).toEqual({ temperature: 20, melted: 1, boiled: 0 });
    // Ice at 0 °C to water at 100 °C is 334 + 420 kJ, and all of it to steam 2260 more.
    expect(energyOf(water, { temperature: 100, melted: 1, boiled: 0 })).toBeCloseTo(754_000, 6);
    expect(energyOf(water, { temperature: 100, melted: 1, boiled: 1 })).toBeCloseTo(3_014_000, 6);
  });
});

describe('a heater', () => {
  it('takes a kilogram of ice to steam in the times mcΔθ and mL give', () => {
    const run = heating(setup());
    expect(at(run, 'temperature', 21)).toBeCloseTo(-10, 1);
    expect(at(run, 'temperature', 42 + 100)).toBeCloseTo(0, 9);
    expect(at(run, 'melted', 42 + 167)).toBeCloseTo(0.5, 2);
    expect(at(run, 'temperature', 42 + 334 + 210)).toBeCloseTo(50, 1);
    expect(at(run, 'boiled', 42 + 334 + 420 + 1130)).toBeCloseTo(0.5, 2);
    expect(at(run, 'temperature', 42 + 334 + 420 + 2260 + 100)).toBeCloseTo(150, 0);
  });

  it('gives back the specific heat capacity of every metal', () => {
    for (const s of SUBSTANCES.filter((x) => x.form === 'block')) {
      const run = heating(setup({ substance: s.id, mass: 2, power: 50, start: 20, duration: 600 }));
      expect(30_000 / (2 * (at(run, 'temperature', 600) - 20))).toBeCloseTo(s.heat[0], 6);
    }
  });

  it('accounts for every joule', () => {
    const run = heating(setup({ substance: 'aluminium', power: 50, start: 20, lagging: 'none', duration: 900 }));
    const kept = 900 * (at(run, 'temperature', 900) - 20);
    expect(at(run, 'supplied', 900)).toBeCloseTo(45_000, 6);
    expect(at(run, 'lost', 900)).toBeGreaterThan(1000);
    expect(kept + at(run, 'lost', 900)).toBeCloseTo(45_000, 3);
  });

  it('loses heat as Newton’s law of cooling has it', () => {
    const run = heating(setup({ substance: 'aluminium', power: 0, start: 90, lagging: 'none', duration: 3000 }));
    const s = SUBSTANCE_BY_ID.get('aluminium')!;
    const slow = 900 / (10 * surface(s, 1));
    expect(at(run, 'temperature', 1500)).toBeCloseTo(20 + 70 * Math.exp(-1500 / slow), 3);
  });

  it('comes out too high without a jacket, and a slow heater lags', () => {
    const c = (over: Partial<HeatingSetup>) => {
      const run = heating(setup({ substance: 'aluminium', power: 50, start: 20, duration: 900, ...over }));
      return 45_000 / (at(run, 'temperature', 900) - 20);
    };
    expect(c({ lagging: 'none' })).toBeGreaterThan(c({ lagging: 'foam' }));
    expect(c({ lagging: 'foam' })).toBeGreaterThan(900);
    const slow = heating(setup({ substance: 'aluminium', power: 50, start: 20, duration: 900, slow: true }));
    // The straight part is as steep as ever; it only starts ten seconds late.
    expect((at(slow, 'temperature', 800) - at(slow, 'temperature', 300)) / 500).toBeCloseTo(50 / 900, 6);
    expect(at(slow, 'temperature', 800)).toBeCloseTo(20 + (50 * (800 - 25 / 2.5)) / 900, 3);
  });

  it('undoes everything when it is turned to cooling', () => {
    const run = heating(setup({ mass: 0.1, power: 500, programme: 'both', duration: 1200 }));
    expect(at(run, 'boiled', 600)).toBeGreaterThan(0.9);
    expect(at(run, 'temperature', 1200)).toBeCloseTo(-20, 6);
    expect(at(run, 'supplied', 1200)).toBeCloseTo(0, 6);
  });

  it('never goes below absolute zero', () => {
    const run = heating(setup({ substance: 'copper', mass: 0.1, power: 3000, programme: 'cool', start: 20, duration: 600 }));
    expect(Math.min(...run.temperature)).toBeGreaterThanOrEqual(-273.151);
  });

  it('turns dry ice straight into gas', () => {
    const run = heating(setup({ substance: 'dry-ice', mass: 0.1, power: 100, start: -100, duration: 640 }));
    expect(at(run, 'boiled', 26.9 + 285.5)).toBeCloseTo(0.5, 2);
    expect(at(run, 'temperature', 300)).toBeCloseTo(-78.5, 9);
  });
});

describe('a wall', () => {
  const wall = (over: Partial<WallSetup> = {}): WallSetup => ({ material: 'brick', thickness: 0.1, indoors: 20, outdoors: 0, heated: false, duration: 24 * 3600, ...over });

  it('lets through the temperature difference over the resistance', () => {
    expect(steadyFlow('brick', 0.1, 20)).toBeCloseTo(20 / (0.13 + 0.1 / 0.6 + 0.04), 12);
    const run = throughWall(wall({ heated: true }));
    for (const k of [0, 200, 480]) expect(run.power[k]).toBeCloseTo(steadyFlow('brick', 0.1, 20), 6);
    expect(run.passed[480]).toBeCloseTo(steadyFlow('brick', 0.1, 20) * 24 * 3600, 0);
    // Straight down from one face to the other.
    const [a, b, c] = [run.through[0], run.through[1], run.through[2]];
    expect(a - b).toBeCloseTo(b - c, 9);
    expect(run.through[CELLS - 1]).toBeGreaterThan(0);
  });

  it('cools a room exponentially when the wall itself holds next to nothing', () => {
    const run = throughWall(wall({ material: 'foam' }));
    const slow = ROOM * (FILMS.inside + 0.1 / WALL_BY_ID.get('foam')!.conducts + FILMS.outside);
    expect(sampleAt(run.indoors, 12 * 3600, 24 * 3600)).toBeCloseTo(20 * Math.exp((-12 * 3600) / slow), 1);
  });

  it('loses from the room and the wall just what gets out', () => {
    const run = throughWall(wall({ thickness: 0.4 }));
    // Heat leaving the room is what the room has cooled by.
    expect(run.passed[480]).toBeCloseTo(ROOM * (20 - run.indoors[480]), 0);
  });

  it('is better thick than thin, and better foam than brick', () => {
    const left = (over: Partial<WallSetup>) => throughWall(wall(over)).indoors[480];
    expect(left({ thickness: 0.4 })).toBeGreaterThan(left({ thickness: 0.1 }) + 5);
    expect(left({ material: 'foam' })).toBeGreaterThan(left({ thickness: 0.4 }));
    expect(left({ material: 'copper', thickness: 0.01 })).toBeLessThan(left({}));
  });
});

describe('radiation', () => {
  const earth = (over: Partial<BalanceSetup> = {}): BalanceSetup => ({ what: 'earth', absorbs: 0.9, light: 1366, room: 20, reflects: 0.3, air: 0.78, start: 15, duration: 60 * YEAR, ...over });

  it('puts the Earth where the one-layer model does', () => {
    // Published for 1366 W/m² and a third reflected: 288.3 K with 0.78, 254.8 K with none, 303.0 K with all.
    expect(balance(earth()).settles + 273.15).toBeCloseTo(288.3, 1);
    expect(balance(earth({ air: 0 })).settles + 273.15).toBeCloseTo(254.8, 1);
    expect(balance(earth({ air: 1 })).settles + 273.15).toBeCloseTo(303, 1);
  });

  it('warms while it absorbs more than it emits, and settles where they are equal', () => {
    const run = balance(earth({ air: 0.85 }));
    expect(run.absorbed[0]).toBeGreaterThan(run.emitted[0]);
    expect(run.temperature[600]).toBeCloseTo(run.settles, 3);
    expect(run.emitted[600]).toBeCloseTo(run.absorbed[600], 3);
    for (let i = 1; i <= 600; i++) expect(run.temperature[i]).toBeGreaterThanOrEqual(run.temperature[i - 1]);
  });

  it('closes a small gap at the rate the slope of T⁴ gives', () => {
    const run = balance(earth({ start: 16, duration: 10 * YEAR }));
    const kelvin = run.settles + 273.15;
    const slow = HOLDS.earth / (4 * (1 - 0.39) * STEFAN * kelvin ** 3);
    const gap = (i: number) => run.temperature[i] - run.settles;
    expect(gap(300) / gap(0)).toBeCloseTo(Math.exp((-5 * YEAR) / slow), 2);
  });

  it('ends a shiny plate and a black one equally hot, the black one sooner', () => {
    const plate = (absorbs: number) => balance({ ...earth(), what: 'plate', absorbs, light: 800, start: 20, duration: 1200 });
    const [black, shiny] = [plate(1), plate(0.2)];
    expect(black.settles).toBeCloseTo(shiny.settles, 9);
    expect(black.temperature[600]).toBeGreaterThan(shiny.temperature[600] + 10);
  });
});

describe('a saved scene', () => {
  const reopened = (heat: unknown) => {
    const tab = makeTab('heat', 'H');
    const file = JSON.parse(serialiseProject({ ...makeProject(), tabs: [tab], activeTabId: tab.id }));
    file.tabs[0].heat = heat;
    return deserialiseProject(JSON.stringify(file)).project.tabs[0].heat;
  };

  it('comes back as it was', () => {
    const { heat } = makeTab('heat');
    heat.view = 'wall';
    heat.values = { ...heat.values, 'wall.thicknessA': 25 };
    heat.choices = { ...heat.choices, 'wall.materialA': 'wood' };
    heat.dials = [{ id: 'wall.materialA', min: null, max: null }, { id: 'wall.thicknessA', min: 5, max: 50 }];
    heat.taken = [{ thickness: 25, rate: 40 }];
    expect(reopened(heat)).toEqual(heat);
  });

  it('can be written with only what differs, and nonsense is left out', () => {
    const back = reopened({ view: 'heater', values: { 'heater.mass': 2, 'heater.power': 'lots' }, choices: { 'heater.substance': 'treacle' }, dials: [{ id: 'heater.mass' }, { id: 'heater.colour' }] });
    expect(back.values['heater.mass']).toBe(2);
    expect(back.values['heater.power']).toBe(50);
    expect(back.choices['heater.substance']).toBe('aluminium');
    expect(back.dials.map((d) => d.id)).toEqual(['heater.mass']);
  });

  it('starts every setting inside its own range', () => {
    for (const v of HEAT_VIEWS) {
      for (const s of v.values) {
        expect(s.default).toBeGreaterThanOrEqual(s.min);
        expect(s.default).toBeLessThanOrEqual(s.max);
      }
      for (const c of v.choices) expect(c.options.map((o) => o.value)).toContain(c.default);
    }
  });
});
