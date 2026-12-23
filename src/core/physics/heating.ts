/* Warming, melting and boiling real substances; heat through walls; and bodies
 * that are warmed and cooled by radiation alone.
 *
 * Joules, kilograms, degrees Celsius, metres and watts throughout. Everything is
 * worked out for a whole run at once, because it is cheap and because a graph
 * wants all of it.
 */

export type SubstanceId = 'water' | 'aluminium' | 'copper' | 'iron' | 'brass' | 'lead' | 'oil' | 'ethanol' | 'stearic' | 'dry-ice';

export interface Substance {
  id: SubstanceId;
  name: string;
  /** What it is called as a solid, a liquid and a gas, where that has its own word. */
  states: [string, string, string];
  /** A block with holes drilled in it, or something poured into a beaker. */
  form: 'block' | 'poured';
  /** J/kg °C as a solid, a liquid and a gas. */
  heat: [number, number, number];
  /** °C. Equal for something that goes straight from solid to gas. */
  melts: number;
  boils: number;
  /** J/kg. For something that sublimes, all of it is in `vaporise`. */
  fuse: number;
  vaporise: number;
  /** kg/m³ in the form it is heated in. */
  density: number;
  colour: string;
}

const METAL = (id: SubstanceId, name: string, heat: number, melts: number, fuse: number, density: number, colour: string): Substance => ({
  id,
  name,
  states: [`solid ${name.toLowerCase()}`, `molten ${name.toLowerCase()}`, 'vapour'],
  form: 'block',
  heat: [heat, heat, heat],
  melts,
  boils: Infinity,
  fuse,
  vaporise: 0,
  density,
  colour,
});

/* Specific heats and latent heats as tabulated in physics textbooks, to the
 * figures a data sheet gives. A metal's is taken as the same hot as cold. */
export const SUBSTANCES: Substance[] = [
  { id: 'water', name: 'Water', states: ['ice', 'water', 'steam'], form: 'poured', heat: [2100, 4200, 2000], melts: 0, boils: 100, fuse: 334_000, vaporise: 2_260_000, density: 1000, colour: '#38bdf8' },
  METAL('aluminium', 'Aluminium', 900, 660, 396_000, 2700, '#cbd5e1'),
  METAL('copper', 'Copper', 385, 1085, 205_000, 8960, '#d08a5a'),
  METAL('iron', 'Iron', 450, 1538, 267_000, 7870, '#94a3b8'),
  METAL('brass', 'Brass', 380, 930, 168_000, 8500, '#d9b44a'),
  METAL('lead', 'Lead', 130, 327, 23_000, 11340, '#7c8798'),
  { id: 'oil', name: 'Cooking oil', states: ['solid fat', 'oil', 'vapour'], form: 'poured', heat: [2000, 2000, 2000], melts: -20, boils: Infinity, fuse: 0, vaporise: 0, density: 920, colour: '#eab308' },
  { id: 'ethanol', name: 'Ethanol', states: ['solid', 'liquid ethanol', 'vapour'], form: 'poured', heat: [2400, 2400, 1700], melts: -114, boils: 78, fuse: 104_000, vaporise: 854_000, density: 790, colour: '#a7c7e7' },
  { id: 'stearic', name: 'Stearic acid', states: ['solid', 'liquid', 'vapour'], form: 'poured', heat: [1760, 2300, 2300], melts: 69, boils: Infinity, fuse: 215_000, vaporise: 0, density: 900, colour: '#f1e4c3' },
  { id: 'dry-ice', name: 'Carbon dioxide', states: ['dry ice', '', 'carbon dioxide gas'], form: 'poured', heat: [1250, 1250, 800], melts: -78.5, boils: -78.5, fuse: 0, vaporise: 571_000, density: 1560, colour: '#e2e8f0' },
];

export const SUBSTANCE_BY_ID = new Map(SUBSTANCES.map((s) => [s.id, s]));

export interface Condition {
  temperature: number;
  /** Shares of it that are no longer solid, and that have become gas. */
  melted: number;
  boiled: number;
}

/** Joules per kilogram at each corner of the heating curve, from the melting point up. */
function corners(s: Substance): { molten: number; boiling: number; gone: number } {
  const molten = s.fuse;
  const boiling = molten + (Number.isFinite(s.boils) ? s.heat[1] * (s.boils - s.melts) : Infinity);
  return { molten, boiling, gone: boiling + s.vaporise };
}

/** Energy in each kilogram, counted from the solid at its melting point. */
export function energyOf(s: Substance, at: Condition): number {
  const { molten, boiling, gone } = corners(s);
  if (at.temperature < s.melts) return s.heat[0] * (at.temperature - s.melts);
  if (at.temperature === s.melts && at.boiled === 0 && at.melted < 1) return at.melted * s.fuse;
  if (at.temperature < s.boils) return molten + s.heat[1] * (at.temperature - s.melts);
  if (at.temperature === s.boils && at.boiled < 1) return boiling + at.boiled * s.vaporise;
  return gone + s.heat[2] * (at.temperature - s.boils);
}

/** The other way round: what so much energy in each kilogram has done to it. */
export function conditionOf(s: Substance, energy: number): Condition {
  const { molten, boiling, gone } = corners(s);
  if (energy < 0) return { temperature: s.melts + energy / s.heat[0], melted: 0, boiled: 0 };
  if (energy < molten) return { temperature: s.melts, melted: energy / s.fuse, boiled: 0 };
  if (energy < boiling) return { temperature: s.melts + (energy - molten) / s.heat[1], melted: 1, boiled: 0 };
  if (energy < gone) return { temperature: s.boils, melted: s.boils > s.melts ? 1 : (energy - boiling) / s.vaporise, boiled: (energy - boiling) / s.vaporise };
  return { temperature: s.boils + (energy - gone) / s.heat[2], melted: 1, boiled: 1 };
}

/** Something at a temperature, in the state it would be found in. */
export const foundAt = (s: Substance, temperature: number): Condition => ({
  temperature,
  melted: temperature >= s.melts ? 1 : 0,
  boiled: temperature >= s.boils ? 1 : 0,
});

export type Programme = 'heat' | 'cool' | 'both';
export type Lagging = 'none' | 'foam' | 'perfect';

/** W/m² °C from the outside of a warm thing to a still room, bare and wrapped in foam. */
const LOSS: Record<Lagging, number> = { none: 10, foam: 1.5, perfect: 0 };
/** An immersion heater has to warm up itself: J/°C, and W/°C into what it is in. */
const HEATER = { stores: 25, passes: 2.5 };

export interface HeatingSetup {
  substance: SubstanceId;
  mass: number;
  power: number;
  start: number;
  room: number;
  lagging: Lagging;
  programme: Programme;
  /** The heater takes time to warm up, as a real one does. */
  slow: boolean;
  duration: number;
}

export interface Heating {
  setup: HeatingSetup;
  substance: Substance;
  time: Float64Array;
  temperature: Float64Array;
  melted: Float64Array;
  boiled: Float64Array;
  /** Joules through the joulemeter, less any taken away by a cooler. */
  supplied: Float64Array;
  /** Joules lost to the room. */
  lost: Float64Array;
}

/** The outside of a cube of it, in square metres. */
export const surface = (s: Substance, mass: number): number => 6 * Math.cbrt(mass / s.density) ** 2;

/** Heater power now: on, or taking heat away at the same rate. */
export const powerAt = (setup: HeatingSetup, t: number): number =>
  setup.programme === 'cool' || (setup.programme === 'both' && t > setup.duration / 2) ? -setup.power : setup.power;

export function heating(setup: HeatingSetup, samples = 1201): Heating {
  const s = SUBSTANCE_BY_ID.get(setup.substance)!;
  const run: Heating = {
    setup,
    substance: s,
    time: new Float64Array(samples),
    temperature: new Float64Array(samples),
    melted: new Float64Array(samples),
    boiled: new Float64Array(samples),
    supplied: new Float64Array(samples),
    lost: new Float64Array(samples),
  };
  const between = setup.duration / (samples - 1);
  // The heater settles in ten seconds or so, which sets how fine the steps must be.
  const steps = Math.max(4, Math.ceil(between / 1));
  const dt = between / steps;
  const leak = LOSS[setup.lagging] * surface(s, setup.mass);
  // Nothing gets colder than cold.
  const floor = s.heat[0] * (-273.15 - s.melts);
  let energy = energyOf(s, foundAt(s, setup.start));
  let element = 0;
  let supplied = 0;
  let lost = 0;
  const flows = (e: number, extra: number, p: number) => {
    const { temperature } = conditionOf(s, e);
    return { into: setup.slow && p > 0 ? HEATER.passes * extra : p, out: leak * (temperature - setup.room) };
  };
  for (let i = 0; i < samples; i++) {
    const now = conditionOf(s, energy);
    run.time[i] = i * between;
    run.temperature[i] = now.temperature;
    run.melted[i] = now.melted;
    run.boiled[i] = now.boiled;
    run.supplied[i] = supplied;
    run.lost[i] = lost;
    if (i === samples - 1) break;
    for (let k = 0; k < steps; k++) {
      const p = powerAt(setup, i * between + (k + 0.5) * dt);
      // By the midpoint of each step. `element` is how much hotter the heater is.
      const a = flows(energy, element, p);
      const half = Math.max(floor, energy + ((a.into - a.out) / setup.mass) * (dt / 2));
      const warmer = setup.slow && p > 0 ? element + ((p - a.into) / HEATER.stores) * (dt / 2) : element;
      const b = flows(half, warmer, p);
      energy = Math.max(floor, energy + ((b.into - b.out) / setup.mass) * dt);
      if (setup.slow && p > 0) element += ((p - b.into) / HEATER.stores) * dt;
      supplied += p * dt;
      lost += b.out * dt;
    }
  }
  return run;
}

/** Where a time falls among the samples, as a whole number and a share of the next. */
export function sampleAt(ys: ArrayLike<number>, t: number, duration: number): number {
  const at = Math.max(0, Math.min(1, t / duration)) * (ys.length - 1);
  const i = Math.min(ys.length - 2, Math.floor(at));
  return ys[i] + (at - i) * (ys[i + 1] - ys[i]);
}

/* What the particles of the flat model are given, in bonds each, for the real
 * substance to be in this state.
 *
 * The model does not know about joules per kilogram, so each stage of the real
 * heating curve is matched to the same stage of its own: warming the solid,
 * melting, warming the liquid, boiling, warming the gas. Within a stage it gets
 * the same share as the real thing has had. In the solid and the gas, energy goes
 * up in step with absolute temperature, as it does in both.
 */
const STAGE = { melt: 0.75, molten: 1.55, boil: 2.2, gone: 4.5, hotter: 2.1 };
const SUBLIME = { melt: 0.9, gone: 3.9, hotter: 1.3 };

export function bondsEach(s: Substance, at: Condition): number {
  const kelvin = at.temperature + 273.15;
  const melts = s.melts + 273.15;
  const boils = s.boils + 273.15;
  if (s.melts === s.boils) {
    if (at.boiled >= 1) return SUBLIME.gone + SUBLIME.hotter * (kelvin / boils - 1);
    return at.boiled > 0 ? SUBLIME.melt + at.boiled * (SUBLIME.gone - SUBLIME.melt) : (SUBLIME.melt * kelvin) / melts;
  }
  if (at.boiled >= 1) return STAGE.gone + STAGE.hotter * (kelvin / boils - 1);
  if (at.boiled > 0) return STAGE.boil + at.boiled * (STAGE.gone - STAGE.boil);
  if (at.melted >= 1) {
    // Something that has no boiling point here is taken to boil at twice its melting point.
    const top = Number.isFinite(boils) ? boils : 2 * melts;
    return STAGE.molten + Math.min(1, (kelvin - melts) / (top - melts)) * (STAGE.boil - STAGE.molten);
  }
  return at.melted > 0 ? STAGE.melt + at.melted * (STAGE.molten - STAGE.melt) : (STAGE.melt * kelvin) / melts;
}

// ------------------------------------------------------------------ walls

export type WallId = 'brick' | 'concrete' | 'wood' | 'glass' | 'foam' | 'copper';

/** W/m °C, and J/m³ °C to warm it. */
export const WALLS: { id: WallId; name: string; conducts: number; stores: number; colour: string }[] = [
  { id: 'brick', name: 'Brick', conducts: 0.6, stores: 1.5e6, colour: '#b4552d' },
  { id: 'concrete', name: 'Concrete', conducts: 0.8, stores: 1.8e6, colour: '#8b929c' },
  { id: 'wood', name: 'Wood', conducts: 0.12, stores: 0.9e6, colour: '#a9743a' },
  { id: 'glass', name: 'Glass', conducts: 0.8, stores: 2.0e6, colour: '#8fd3e8' },
  { id: 'foam', name: 'Polystyrene foam', conducts: 0.033, stores: 0.03e6, colour: '#e8edf2' },
  { id: 'copper', name: 'Copper', conducts: 385, stores: 3.4e6, colour: '#d08a5a' },
];

export const WALL_BY_ID = new Map(WALLS.map((w) => [w.id, w]));

/** m² °C/W for the still air against each face of a wall, as building tables have it. */
export const FILMS = { inside: 0.13, outside: 0.04 };
/** J/°C of room, and what is in it, behind each square metre of wall. */
export const ROOM = 100_000;

export interface WallSetup {
  material: WallId;
  /** Metres. */
  thickness: number;
  indoors: number;
  outdoors: number;
  /** Hold the room at its temperature, and see what that takes. */
  heated: boolean;
  /** Seconds. */
  duration: number;
}

export interface WallRun {
  setup: WallSetup;
  /** Seconds. */
  time: Float64Array;
  indoors: Float64Array;
  /** W/m² leaving the room, and the total that has, J/m². */
  power: Float64Array;
  passed: Float64Array;
  /** Temperatures through the wall, from the inside face, `CELLS` for each time. */
  through: Float64Array;
}

export const CELLS = 20;

/** W/m² once everything has settled, for a temperature difference. */
export const steadyFlow = (material: WallId, thickness: number, difference: number): number =>
  difference / (FILMS.inside + thickness / WALL_BY_ID.get(material)!.conducts + FILMS.outside);

export function throughWall(setup: WallSetup, samples = 481): WallRun {
  const wall = WALL_BY_ID.get(setup.material)!;
  const run: WallRun = {
    setup,
    time: new Float64Array(samples),
    indoors: new Float64Array(samples),
    power: new Float64Array(samples),
    passed: new Float64Array(samples),
    through: new Float64Array(samples * CELLS),
  };
  const dx = setup.thickness / CELLS;
  // Resistances from the middle of one cell to the middle of the next, and out to the air.
  const inner = dx / wall.conducts;
  const first = FILMS.inside + inner / 2;
  const last = inner / 2 + FILMS.outside;
  const holds = wall.stores * dx;
  const dt = setup.duration / (samples - 1);
  // Starts as it would be after a long time with the heating on.
  let room = setup.indoors;
  const flow = steadyFlow(setup.material, setup.thickness, room - setup.outdoors);
  const cells = Float64Array.from({ length: CELLS }, (_, i) => room - flow * (first + i * inner));
  let passed = 0;
  /* Implicit, because a thin sheet of copper would otherwise need microseconds.
   * One unknown for the room and one for each cell, each touching its neighbours. */
  const n = CELLS + 1;
  const low = new Float64Array(n);
  const mid = new Float64Array(n);
  const high = new Float64Array(n);
  const rhs = new Float64Array(n);
  for (let k = 0; k < samples; k++) {
    run.time[k] = k * dt;
    run.indoors[k] = room;
    run.power[k] = (room - cells[0]) / first;
    run.passed[k] = passed;
    run.through.set(cells, k * CELLS);
    if (k === samples - 1) break;
    for (let part = 0; part < 4; part++) {
      const h = dt / 4;
      mid[0] = setup.heated ? 1 : 1 + h / (ROOM * first);
      high[0] = setup.heated ? 0 : -h / (ROOM * first);
      rhs[0] = room;
      for (let i = 0; i < CELLS; i++) {
        const before = 1 / (i === 0 ? first : inner);
        const after = 1 / (i === CELLS - 1 ? last : inner);
        low[i + 1] = (-h / holds) * before;
        mid[i + 1] = 1 + (h / holds) * (before + after);
        high[i + 1] = i === CELLS - 1 ? 0 : (-h / holds) * after;
        rhs[i + 1] = cells[i] + (i === CELLS - 1 ? (h / holds) * after * setup.outdoors : 0);
      }
      for (let i = 1; i < n; i++) {
        const w = low[i] / mid[i - 1];
        mid[i] -= w * high[i - 1];
        rhs[i] -= w * rhs[i - 1];
      }
      for (let i = n - 1; i >= 0; i--) {
        const value = (rhs[i] - (i === n - 1 ? 0 : high[i] * cells[i])) / mid[i];
        if (i === 0) room = value;
        else cells[i - 1] = value;
      }
      passed += ((room - cells[0]) / first) * h;
    }
  }
  return run;
}

// ------------------------------------------------------------------ radiation

export const STEFAN = 5.670374419e-8;

export interface BalanceSetup {
  what: 'plate' | 'earth';
  /** Plate: share of all radiation it absorbs, which is also how well it emits. */
  absorbs: number;
  /** Plate: W/m² arriving from the lamp. Earth: W/m² of sunlight facing the Sun. */
  light: number;
  /** Plate: °C of everything round it. */
  room: number;
  /** Earth: share of sunlight reflected, and of infrared the air absorbs. */
  reflects: number;
  air: number;
  /** °C at the start. */
  start: number;
  duration: number;
}

/** J/m² °C: three millimetres of aluminium, lit on one side; and seventy metres of sea. */
export const HOLDS = { plate: 7300, earth: 2.9e8 };
export const YEAR = 3.156e7;

export interface Balance {
  setup: BalanceSetup;
  /** Seconds. */
  time: Float64Array;
  temperature: Float64Array;
  /** W/m². */
  absorbed: Float64Array;
  emitted: Float64Array;
  /** Where it is heading. */
  settles: number;
}

/** W/m² absorbed and emitted at a temperature. */
export function radiation(setup: BalanceSetup, celsius: number): { absorbed: number; emitted: number } {
  const glow = STEFAN * (celsius + 273.15) ** 4;
  if (setup.what === 'plate') {
    // Lit on the front; both faces see the room and both of them glow.
    return { absorbed: setup.absorbs * (setup.light + 2 * STEFAN * (setup.room + 273.15) ** 4), emitted: 2 * setup.absorbs * glow };
  }
  /* A sphere catches a disc's worth of sunlight and spreads it over four times
   * the area. The air takes `air` of the infrared going up and sends half of
   * that back down, so what gets away is that much less. */
  return { absorbed: ((1 - setup.reflects) * setup.light) / 4, emitted: (1 - setup.air / 2) * glow };
}

export function balance(setup: BalanceSetup, samples = 601): Balance {
  const { absorbed } = radiation(setup, 0);
  const share = setup.what === 'plate' ? 2 * setup.absorbs : 1 - setup.air / 2;
  const run: Balance = {
    setup,
    time: new Float64Array(samples),
    temperature: new Float64Array(samples),
    absorbed: new Float64Array(samples),
    emitted: new Float64Array(samples),
    settles: (absorbed / (share * STEFAN)) ** 0.25 - 273.15,
  };
  const dt = setup.duration / (samples - 1);
  const rate = (celsius: number) => {
    const r = radiation(setup, celsius);
    return (r.absorbed - r.emitted) / HOLDS[setup.what];
  };
  let now = setup.start;
  for (let i = 0; i < samples; i++) {
    const r = radiation(setup, now);
    run.time[i] = i * dt;
    run.temperature[i] = now;
    run.absorbed[i] = r.absorbed;
    run.emitted[i] = r.emitted;
    const parts = 4;
    const h = dt / parts;
    for (let k = 0; k < parts; k++) {
      const a = rate(now);
      const b = rate(now + (h / 2) * a);
      const c = rate(now + (h / 2) * b);
      const d = rate(now + h * c);
      now += (h / 6) * (a + 2 * b + 2 * c + d);
    }
  }
  return run;
}
