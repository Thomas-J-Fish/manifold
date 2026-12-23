/* Machines that turn currents into movement and movement into voltages.
 *
 * Six of them, and only two laws between them. A wire of length l in a field B
 * is pushed by BIl across both; and the voltage round a loop is −dΦ/dt, however
 * the flux through it comes to change. A motor and a generator are the same
 * coil and the same equations, run from different ends, which is why there is
 * one coil here and a switch for what drives it.
 *
 *   wire         F = BIl sin θ, hung so that the push swings it
 *   coil         flux NBA sin α, turning effect NIBA cos α, through a split
 *                ring or slip rings; driven by a battery or by hand
 *   induce       a bar magnet, or an electromagnet, and a coil on a meter
 *   speaker      a coil in a ring magnet, on a cone, either way round
 *   transformer  two windings on one core, as a circuit: v = iR + N dφ/dt
 *   grid         a power station, two transformers and the cables between
 *
 * Every setting is a number with a key, or a choice between names, so that the
 * panel, the dials in a lesson and the saved file are all made from the lists
 * in MACHINES and nothing has to be written three times.
 */

import type { ValueSpec } from './circuit';

export type MachineView = 'wire' | 'coil' | 'induce' | 'speaker' | 'transformer' | 'grid';

export interface ChoiceSpec {
  key: string;
  label: string;
  hint?: string;
  default: string;
  options: { value: string; label: string }[];
}

/** Which choices a setting belongs to; without one it is always there. */
export type SettingSpec = ValueSpec & { when?: Record<string, string> };

export interface MachineSpec {
  view: MachineView;
  name: string;
  blurb: string;
  choices: ChoiceSpec[];
  values: SettingSpec[];
}

export const MACHINES: MachineSpec[] = [
  {
    view: 'wire',
    name: 'Force on a wire',
    blurb: 'A wire hung between the poles of a magnet. The current is pushed sideways, across the field and across itself, so the wire swings.',
    choices: [
      {
        key: 'current',
        label: 'Current flows',
        default: 'in',
        options: [
          { value: 'in', label: 'Away from you' },
          { value: 'out', label: 'Towards you' },
        ],
      },
      {
        key: 'field',
        label: 'North pole',
        default: 'top',
        options: [
          { value: 'top', label: 'On top' },
          { value: 'bottom', label: 'Underneath' },
        ],
      },
    ],
    values: [
      { key: 'field', label: 'Flux density', unit: 'mT', default: 200, min: 0, max: 1000, step: 10 },
      { key: 'current', label: 'Current', unit: 'A', default: 2, min: 0, max: 10, step: 0.1 },
      { key: 'length', label: 'Length in the field', unit: 'cm', default: 5, min: 1, max: 10, step: 0.5 },
      { key: 'angle', label: 'Angle between wire and field', unit: '°', default: 90, min: 0, max: 90, step: 1 },
      { key: 'mass', label: 'Mass of the wire', unit: 'g', default: 5, min: 1, max: 50, step: 0.5 },
    ],
  },
  {
    view: 'coil',
    name: 'Turning coil',
    blurb: 'One coil between two poles. Feed it a current and it is a motor; turn it and it is a generator.',
    choices: [
      {
        key: 'drive',
        label: 'Used as',
        default: 'motor',
        options: [
          { value: 'motor', label: 'A motor' },
          { value: 'generator', label: 'A generator' },
        ],
      },
      {
        key: 'contacts',
        label: 'Contacts',
        default: 'split',
        hint: 'A split ring swaps the connections every half turn. Slip rings never do.',
        options: [
          { value: 'split', label: 'Split ring' },
          { value: 'slip', label: 'Slip rings' },
        ],
      },
    ],
    values: [
      { key: 'field', label: 'Flux density', unit: 'mT', default: 200, min: 0, max: 1000, step: 10 },
      { key: 'turns', label: 'Turns on the coil', unit: '', default: 50, min: 1, max: 500, step: 1 },
      { key: 'width', label: 'Width of the coil', unit: 'cm', default: 4, min: 1, max: 8, step: 0.5 },
      { key: 'length', label: 'Length in the field', unit: 'cm', default: 5, min: 1, max: 8, step: 0.5 },
      { key: 'voltage', label: 'Battery', unit: 'V', default: 3, min: -12, max: 12, step: 0.1, when: { drive: 'motor' } },
      { key: 'load', label: 'Load on the axle', unit: 'mN m', default: 1, min: 0, max: 20, step: 0.1, when: { drive: 'motor' } },
      { key: 'speed', label: 'Turned at', unit: 'rev/s', default: 1, min: -5, max: 5, step: 0.1, when: { drive: 'generator' } },
      { key: 'resistance', label: 'Resistance of the circuit', unit: 'Ω', default: 5, min: 0.5, max: 100, step: 0.5 },
    ],
  },
  {
    view: 'induce',
    name: 'Magnet and coil',
    blurb: 'Move a magnet near a coil and the coil makes a voltage, for as long as it moves. A magnet at rest makes none, however strong it is.',
    choices: [
      {
        key: 'source',
        label: 'Field from',
        default: 'magnet',
        options: [
          { value: 'magnet', label: 'A magnet' },
          { value: 'electromagnet', label: 'An electromagnet' },
        ],
      },
      {
        key: 'motion',
        label: 'The magnet',
        default: 'shake',
        options: [
          { value: 'still', label: 'Stays still' },
          { value: 'in', label: 'Goes in and stops' },
          { value: 'through', label: 'Goes right through' },
          { value: 'shake', label: 'In and out' },
        ],
      },
      {
        key: 'leading',
        label: 'Pole nearest the coil',
        default: 'north',
        options: [
          { value: 'north', label: 'North' },
          { value: 'south', label: 'South' },
        ],
      },
      {
        key: 'circuit',
        label: 'Circuit',
        default: 'closed',
        hint: 'With a gap in the circuit there is still a voltage, but no current, and so nothing pushing back.',
        options: [
          { value: 'closed', label: 'Complete' },
          { value: 'open', label: 'Broken' },
        ],
      },
    ],
    values: [
      { key: 'strength', label: 'Strength of the magnet', unit: 'mT', default: 1000, min: 0, max: 1300, step: 10, when: { source: 'magnet' } },
      { key: 'speed', label: 'Speed', unit: 'cm/s', default: 20, min: 1, max: 100, step: 1, when: { source: 'magnet' } },
      { key: 'place', label: 'Distance from the coil', unit: 'cm', default: 8, min: 0, max: 15, step: 0.5, when: { source: 'magnet', motion: 'still' } },
      { key: 'supply', label: 'Current in the electromagnet', unit: 'A', default: 2, min: -10, max: 10, step: 0.1, when: { source: 'electromagnet' } },
      { key: 'turns', label: 'Turns on the coil', unit: '', default: 200, min: 1, max: 1000, step: 1 },
      { key: 'resistance', label: 'Resistance of the circuit', unit: 'Ω', default: 20, min: 1, max: 1000, step: 1 },
    ],
  },
  {
    view: 'speaker',
    name: 'Loudspeaker and microphone',
    blurb: 'A coil on a cone, in the gap of a ring magnet. Put an alternating current in and sound comes out; put sound in and an alternating current comes out.',
    choices: [
      {
        key: 'job',
        label: 'Used as',
        default: 'speaker',
        options: [
          { value: 'speaker', label: 'A loudspeaker' },
          { value: 'microphone', label: 'A microphone' },
        ],
      },
    ],
    values: [
      { key: 'frequency', label: 'Frequency', unit: 'Hz', default: 250, min: 50, max: 1000, step: 5 },
      { key: 'current', label: 'Greatest current', unit: 'A', default: 0.5, min: 0, max: 2, step: 0.05, when: { job: 'speaker' } },
      { key: 'movement', label: 'How far the sound moves the cone', unit: 'µm', default: 20, min: 0, max: 100, step: 1, when: { job: 'microphone' } },
      { key: 'field', label: 'Flux density in the gap', unit: 'mT', default: 800, min: 0, max: 1500, step: 10 },
      { key: 'turns', label: 'Turns on the coil', unit: '', default: 50, min: 1, max: 200, step: 1 },
    ],
  },
  {
    view: 'transformer',
    name: 'Transformer',
    blurb: 'Two coils on one iron core and no wire between them. The first makes a changing field, the core carries it, and the change makes a voltage in the second.',
    choices: [
      {
        key: 'supply',
        label: 'Supply',
        default: 'ac',
        options: [
          { value: 'ac', label: 'Alternating' },
          { value: 'dc', label: 'Direct' },
        ],
      },
    ],
    values: [
      { key: 'primary', label: 'Turns on the primary', unit: '', default: 400, min: 50, max: 1000, step: 10 },
      { key: 'secondary', label: 'Turns on the secondary', unit: '', default: 200, min: 50, max: 1000, step: 10 },
      { key: 'voltage', label: 'Supply voltage', unit: 'V', default: 12, min: 0, max: 24, step: 0.5 },
      { key: 'frequency', label: 'Frequency', unit: 'Hz', default: 50, min: 10, max: 200, step: 5, when: { supply: 'ac' } },
      { key: 'load', label: 'Resistance of the lamp', unit: 'Ω', default: 12, min: 1, max: 200, step: 1 },
      { key: 'winding', label: 'Resistance of each winding', unit: 'Ω', default: 0.2, min: 0.01, max: 5, step: 0.01 },
    ],
  },
  {
    view: 'grid',
    name: 'The National Grid',
    blurb: 'The same power can be sent as a large current at a low voltage, or a small current at a high one. Only the current heats the cables.',
    choices: [],
    values: [
      { key: 'power', label: 'Power the town needs', unit: 'MW', default: 20, min: 1, max: 100, step: 1 },
      { key: 'generated', label: 'Generated at', unit: 'kV', default: 25, min: 5, max: 30, step: 1 },
      { key: 'line', label: 'Sent at', unit: 'kV', default: 400, min: 25, max: 400, step: 5 },
      { key: 'cables', label: 'Resistance of the cables', unit: 'Ω', default: 5, min: 0.5, max: 30, step: 0.5 },
    ],
  },
];

export const MACHINE_BY_VIEW = new Map(MACHINES.map((m) => [m.view, m]));

/** Settings are kept under `view.key`, so that changing view loses nothing. */
export const settingKey = (view: MachineView, key: string): string => `${view}.${key}`;

export const defaultSettings = (): Record<string, number> =>
  Object.fromEntries(MACHINES.flatMap((m) => m.values.map((v) => [settingKey(m.view, v.key), v.default])));

export const defaultChoices = (): Record<string, string> =>
  Object.fromEntries(MACHINES.flatMap((m) => m.choices.map((c) => [settingKey(m.view, c.key), c.default])));

export interface Settings {
  view: MachineView;
  values: Record<string, number>;
  choices: Record<string, string>;
}

/** Reads one view's settings by their short names. */
export function reader(s: Settings): { n: (key: string) => number; is: (key: string, value: string) => boolean } {
  const spec = MACHINE_BY_VIEW.get(s.view);
  return {
    n: (key) => s.values[settingKey(s.view, key)] ?? spec?.values.find((v) => v.key === key)?.default ?? 0,
    is: (key, value) => (s.choices[settingKey(s.view, key)] ?? spec?.choices.find((c) => c.key === key)?.default) === value,
  };
}

/** The settings that mean something with the choices as they are. */
export function settingsShown(s: Settings): SettingSpec[] {
  const { is } = reader(s);
  return (MACHINE_BY_VIEW.get(s.view)?.values ?? []).filter((v) => Object.entries(v.when ?? {}).every(([key, value]) => is(key, value)));
}

const G = 9.81;

// ------------------------------------------------------------------ a wire in a field

export interface WireState {
  /** Newtons, and positive to the right as drawn. */
  force: number;
  weight: number;
  /** Angle the wire's supports make with the vertical once it has settled. */
  swing: number;
  /** +1 for current into the page. */
  way: 1 | -1;
  /** +1 for a field pointing down. */
  down: 1 | -1;
}

export function wireState(s: Settings): WireState {
  const { n, is } = reader(s);
  const way = is('current', 'in') ? 1 : -1;
  const down = is('field', 'top') ? 1 : -1;
  const size = (n('field') / 1000) * n('current') * (n('length') / 100) * Math.sin((n('angle') * Math.PI) / 180);
  /* x right, y up, z towards the reader. F = I l × B, with the current along
   * −z when it flows away and the field along −y when north is on top:
   * (−ẑ) × (−ŷ) = ẑ × ŷ = −x̂. */
  const force = -way * down * size;
  const weight = (n('mass') / 1000) * G;
  return { force, weight, swing: Math.atan2(force, weight), way, down };
}

// ------------------------------------------------------------------ runs

/** One quantity through time, for the chart. */
export interface Series {
  id: string;
  label: string;
  unit: string;
  colour: string;
  values: Float64Array;
}

export interface MachineRun {
  times: Float64Array;
  series: Series[];
}

export const at = (run: MachineRun, id: string, t: number): number => {
  const list = run.series.find((x) => x.id === id)?.values;
  if (!list) return NaN;
  const n = run.times.length;
  const step = run.times[1] - run.times[0];
  const k = Math.max(0, Math.min(n - 1, t / step));
  const i = Math.min(n - 2, Math.floor(k));
  return list[i] + (k - i) * (list[i + 1] - list[i]);
};

const BLUE = '#38bdf8';
const AMBER = '#fbbf24';
const GREEN = '#34d399';
const RED = '#f87171';
const VIOLET = '#a78bfa';

const timesTo = (seconds: number, samples: number): Float64Array =>
  Float64Array.from({ length: samples }, (_, i) => (i / (samples - 1)) * seconds);

// ------------------------------------------------------------------ the turning coil

/** How long the gap in a split ring takes to pass a brush, as an angle either
 * side of the moment the coil stands across the field. */
export const BRUSH_GAP = 0.09;
const AXLE_FRICTION = 2e-5;
const COIL_INERTIA = 1.5e-4;

export interface CoilNumbers {
  /** N B A: the most flux the coil can link, in webers. */
  linkage: number;
  resistance: number;
}

export function coilNumbers(s: Settings): CoilNumbers {
  const { n } = reader(s);
  return {
    linkage: (n('turns') * n('field') * n('width') * n('length')) / 1e7,
    resistance: n('resistance'),
  };
}

/**
 * How the contacts join the coil to the circuit when its plane is at `angle`
 * to the field: straight, crossed over, or not at all while a gap passes.
 */
export function contact(split: boolean, angle: number): -1 | 0 | 1 {
  if (!split) return 1;
  const c = Math.cos(angle);
  if (Math.abs(c) < Math.sin(BRUSH_GAP)) return 0;
  return c > 0 ? 1 : -1;
}

/**
 * The coil's plane starts along the field, where the push turns it best.
 *
 * As a motor: the battery drives a current through the coil, against the
 * voltage the turning coil makes for itself, and the current's turning effect
 * works against the load, the friction and the coil's own inertia. As a
 * generator, the speed is whatever the hand says.
 */
export function runCoil(s: Settings, seconds: number): MachineRun {
  const { n, is } = reader(s);
  const { linkage, resistance } = coilNumbers(s);
  const split = is('contacts', 'split');
  const samples = 2401;
  const times = timesTo(seconds, samples);
  const angle = new Float64Array(samples);
  const speed = new Float64Array(samples);
  const current = new Float64Array(samples);
  const turning = new Float64Array(samples);
  const output = new Float64Array(samples);
  const flux = new Float64Array(samples);

  if (is('drive', 'generator')) {
    const w = 2 * Math.PI * n('speed');
    for (let i = 0; i < samples; i++) {
      const a = w * times[i];
      angle[i] = a;
      speed[i] = n('speed');
      const v = contact(split, a) * linkage * w * Math.cos(a);
      output[i] = v;
      current[i] = v / resistance;
      flux[i] = 1000 * linkage * Math.sin(a);
      // What the hand has to supply, and it is always against the turning.
      turning[i] = -1000 * linkage * Math.cos(a) * contact(split, a) * current[i];
    }
    return {
      times,
      series: [
        { id: 'output', label: 'Voltage out', unit: 'V', colour: BLUE, values: output },
        { id: 'flux', label: 'Flux through the coil', unit: 'mWb', colour: VIOLET, values: flux },
        { id: 'turning', label: 'Turning effect of the current', unit: 'mN m', colour: RED, values: turning },
        { id: 'angle', label: 'Angle turned', unit: 'rad', colour: GREEN, values: angle },
        { id: 'speed', label: 'Speed', unit: 'rev/s', colour: GREEN, values: speed },
        { id: 'current', label: 'Current', unit: 'A', colour: AMBER, values: current },
      ],
    };
  }

  const load = n('load') / 1000;
  const supply = n('voltage');
  const currentAt = (a: number, w: number): number => {
    const c = contact(split, a);
    return c === 0 ? 0 : (c * supply - linkage * w * Math.cos(a)) / resistance;
  };
  const torque = (a: number, w: number): number => linkage * Math.cos(a) * currentAt(a, w);
  const rate = (a: number, w: number): number => {
    const drive = torque(a, w) - AXLE_FRICTION * w;
    // A load only ever holds back: at rest it takes what it is given.
    if (Math.abs(w) < 1e-3 && Math.abs(drive) <= load) return -w / 1e-3;
    return (drive - load * Math.sign(w || drive)) / COIL_INERTIA;
  };
  let a = 0;
  let w = 0;
  const fine = 8;
  const h = (times[1] - times[0]) / fine;
  for (let i = 0; i < samples; i++) {
    angle[i] = a;
    speed[i] = w / (2 * Math.PI);
    current[i] = currentAt(a, w);
    turning[i] = 1000 * torque(a, w);
    for (let j = 0; j < fine; j++) {
      const half = w + (h / 2) * rate(a, w);
      const middle = a + (h / 2) * w;
      const next = w + h * rate(middle, half);
      a += h * half;
      // Stopped by the load, not turned round by it.
      w = Math.abs(next) < 0.02 && Math.sign(next) !== Math.sign(w) && Math.abs(torque(a, 0)) <= load ? 0 : next;
    }
  }
  return {
    times,
    series: [
      { id: 'turning', label: 'Turning effect', unit: 'mN m', colour: RED, values: turning },
      { id: 'speed', label: 'Speed', unit: 'rev/s', colour: GREEN, values: speed },
      { id: 'current', label: 'Current in the coil', unit: 'A', colour: AMBER, values: current },
      { id: 'angle', label: 'Angle turned', unit: 'rad', colour: VIOLET, values: angle },
    ],
  };
}

// ------------------------------------------------------------------ a magnet and a coil

export const BAR = { length: 0.07, radius: 0.008 };
export const COIL = { length: 0.05, radius: 0.02 };
/** The electromagnet stands this far from the coil, centre to centre. */
export const ELECTROMAGNET_AT = -0.075;
const ELECTROMAGNET_TURNS = 400;
/** The electromagnet's current takes about this long to change. */
const SWITCHING = 0.12;

/**
 * Flux through one turn of the coil, averaged along it, for a magnet whose
 * centre is `z` from the coil's: the exact result for a thin magnet, since a
 * turn sees each end as a point that flux spreads out from evenly.
 */
export function bandFlux(z: number, pole: number): number {
  const a = COIL.radius;
  const half = COIL.length / 2;
  const mean = (from: number) => (Math.hypot(half - from, a) - Math.hypot(-half - from, a)) / COIL.length;
  return (pole / 2) * (mean(z - BAR.length / 2) - mean(z + BAR.length / 2));
}

/** Where the magnet is at each moment, in metres, with the coil at zero. */
export function magnetAt(s: Settings, t: number): number {
  const { n, is } = reader(s);
  if (is('source', 'electromagnet')) return ELECTROMAGNET_AT;
  const v = n('speed') / 100;
  const start = -0.11;
  if (is('motion', 'still')) return -n('place') / 100;
  if (is('motion', 'through')) return start + v * Math.max(0, t - 0.2);
  if (is('motion', 'in')) {
    // Slowed over the last centimetre, as a hand would.
    const travel = v * Math.max(0, t - 0.2);
    const full = -start;
    const brake = 0.02;
    return start + (travel < full - brake ? travel : full - brake * Math.exp(-(travel - full + brake) / brake));
  }
  const reach = 0.045;
  return -0.065 + reach * Math.sin((v / reach) * t - Math.PI / 2);
}

/** How far on the electromagnet is: on at half a second, off at two. */
function switchedOn(t: number): number {
  const on = 0.5;
  const off = 2;
  if (t < on) return 0;
  const risen = 1 - Math.exp(-(Math.min(t, off) - on) / SWITCHING);
  return t < off ? risen : risen * Math.exp(-(t - off) / SWITCHING);
}

export function runInduction(s: Settings, seconds: number): MachineRun {
  const { n, is } = reader(s);
  const sign = is('leading', 'north') ? 1 : -1;
  const electro = is('source', 'electromagnet');
  const MU0 = 4e-7 * Math.PI;
  const area = Math.PI * BAR.radius ** 2;
  // With an iron core it is about as strong as a magnet of the same shape.
  const pole = electro ? 120 * MU0 * ((ELECTROMAGNET_TURNS * n('supply')) / BAR.length) * area : (n('strength') / 1000) * area;
  const samples = 2401;
  const times = timesTo(seconds, samples);
  const fluxAt = (t: number) => sign * bandFlux(magnetAt(s, t), pole) * (electro ? switchedOn(t) : 1);
  const h = 1e-5;
  const place = new Float64Array(samples);
  const flux = new Float64Array(samples);
  const voltage = new Float64Array(samples);
  const current = new Float64Array(samples);
  const push = new Float64Array(samples);
  const closed = is('circuit', 'closed');
  for (let i = 0; i < samples; i++) {
    const t = times[i];
    const z = magnetAt(s, t);
    place[i] = 100 * z;
    flux[i] = 1e6 * fluxAt(t);
    const v = (-n('turns') * (fluxAt(t + h) - fluxAt(t - h))) / (2 * h);
    voltage[i] = 1000 * v;
    const amps = closed ? v / n('resistance') : 0;
    current[i] = 1000 * amps;
    // N I dΦ/dz, which is always back the way it came.
    const slope = (sign * (bandFlux(z + 1e-6, pole) - bandFlux(z - 1e-6, pole))) / 2e-6;
    push[i] = electro ? 0 : 1000 * n('turns') * amps * slope;
  }
  return {
    times,
    series: [
      { id: 'voltage', label: 'Voltage across the coil', unit: 'mV', colour: BLUE, values: voltage },
      { id: 'flux', label: 'Flux through each turn', unit: 'µWb', colour: VIOLET, values: flux },
      { id: 'current', label: 'Current', unit: 'mA', colour: AMBER, values: current },
      { id: 'push', label: 'Push on the magnet', unit: 'mN', colour: RED, values: push },
      { id: 'place', label: 'Position of the magnet', unit: 'cm', colour: GREEN, values: place },
    ],
  };
}

// ------------------------------------------------------------------ loudspeaker, microphone

const CONE = { mass: 0.008, stiffness: 1200, damping: 1.5, coilRadius: 0.0125 };
export const SPEED_OF_SOUND = 340;

export interface SpeakerNumbers {
  /** Wire in the gap, in metres. */
  wire: number;
  /** Newtons for each amp, and volts for each metre per second. */
  factor: number;
  /** How far the cone moves each way, in metres. */
  reach: number;
  /** How far behind the current the movement is, in radians. */
  lag: number;
}

export function speakerNumbers(s: Settings): SpeakerNumbers {
  const { n, is } = reader(s);
  const wire = n('turns') * 2 * Math.PI * CONE.coilRadius;
  const factor = (n('field') / 1000) * wire;
  const w = 2 * Math.PI * n('frequency');
  if (is('job', 'microphone')) return { wire, factor, reach: n('movement') * 1e-6, lag: 0 };
  const inPhase = CONE.stiffness - CONE.mass * w * w;
  const outOfPhase = CONE.damping * w;
  return { wire, factor, reach: (factor * n('current')) / Math.hypot(inPhase, outOfPhase), lag: Math.atan2(outOfPhase, inPhase) };
}

export function runSpeaker(s: Settings, seconds: number): MachineRun {
  const { n, is } = reader(s);
  const { factor, reach, lag } = speakerNumbers(s);
  const w = 2 * Math.PI * n('frequency');
  const times = timesTo(seconds, 1201);
  const moved = times.map((t) => 1e6 * reach * Math.sin(w * t - lag));
  if (is('job', 'microphone')) {
    return {
      times,
      series: [
        { id: 'moved', label: 'Movement of the cone', unit: 'µm', colour: GREEN, values: moved },
        { id: 'voltage', label: 'Voltage made', unit: 'mV', colour: BLUE, values: times.map((t) => 1000 * factor * reach * w * Math.cos(w * t)) },
      ],
    };
  }
  return {
    times,
    series: [
      { id: 'current', label: 'Current in the coil', unit: 'A', colour: AMBER, values: times.map((t) => n('current') * Math.sin(w * t)) },
      { id: 'force', label: 'Force on the coil', unit: 'N', colour: RED, values: times.map((t) => factor * n('current') * Math.sin(w * t)) },
      { id: 'moved', label: 'Movement of the cone', unit: 'µm', colour: GREEN, values: moved },
    ],
  };
}

// ------------------------------------------------------------------ a transformer

/** Transformer steel: a core 30 cm round and 6 cm² across, full at 1.8 T. */
const CORE = { round: 0.3, area: 6e-4, permeability: 5000, full: 1.8 };
const FREE_SPACE = 4e-7 * Math.PI;

/** Flux round the core for this many ampere-turns: in proportion until the iron
 * is full, and hardly any more after that. */
function coreFlux(ampereTurns: number): number {
  const h = ampereTurns / CORE.round;
  return CORE.area * (FREE_SPACE * h + CORE.full * Math.tanh((FREE_SPACE * CORE.permeability * h) / CORE.full));
}

/**
 * Both windings are a resistance in series with N dφ/dt, and they share φ, so
 * the whole machine is one equation for the flux:
 *
 *   dφ/dt (N₁²/R₁ + N₂²/R₂) = N₁V₁/R₁ − F
 *
 * where F is the ampere-turns the core needs for that flux. Nothing in it says that voltages go as the
 * turns or that power in is power out; those are what comes of it when the
 * core is good and the windings are thick. With a steady supply the flux climbs
 * until the core is full, and then nothing is changing and nothing comes out.
 */
export function runTransformer(s: Settings, seconds: number): MachineRun {
  const { n, is } = reader(s);
  const n1 = n('primary');
  const n2 = n('secondary');
  const r1 = n('winding');
  const r2 = n('winding') + n('load');
  const peak = n('voltage') * Math.SQRT2;
  const w = 2 * Math.PI * n('frequency');
  const dc = is('supply', 'dc');
  const on = 0.01;
  const supplyAt = (t: number) => (dc ? (t >= on ? n('voltage') : 0) : peak * Math.sin(w * t));
  const back = (n1 * n1) / r1 + (n2 * n2) / r2;

  const samples = 2001;
  const times = timesTo(seconds, samples);
  const supply = new Float64Array(samples);
  const out = new Float64Array(samples);
  const first = new Float64Array(samples);
  const second = new Float64Array(samples);
  const flux = new Float64Array(samples);
  const fine = Math.max(1, Math.ceil((times[1] - times[0]) / 2e-5));
  const h = (times[1] - times[0]) / fine;
  const most = (n1 * Math.max(peak, n('voltage'))) / r1 + 1;
  // The ampere-turns for which φ·back + hF comes to `known`; it only ever rises.
  const solve = (known: number, step: number): number => {
    let low = -most;
    let high = most;
    for (let k = 0; k < 48; k++) {
      const middle = (low + high) / 2;
      if (coreFlux(middle) * back + step * middle < known) low = middle;
      else high = middle;
    }
    return (low + high) / 2;
  };
  // Started where a transformer left running would be, not from cold.
  let drive = dc ? 0 : solve((-peak / (n1 * w)) * back, 0);
  let phi = coreFlux(drive);
  for (let i = 0; i < samples; i++) {
    const slope = ((n1 * supplyAt(times[i])) / r1 - drive) / back;
    supply[i] = supplyAt(times[i]);
    first[i] = (supply[i] - n1 * slope) / r1;
    second[i] = (n2 * slope) / r2;
    out[i] = second[i] * n('load');
    flux[i] = 1000 * phi;
    for (let j = 0; j < fine; j++) {
      const next = times[i] + (j + 1) * h;
      drive = solve(phi * back + (h * n1 * supplyAt(next)) / r1, h);
      phi = coreFlux(drive);
    }
  }
  return {
    times,
    series: [
      { id: 'supply', label: 'Voltage in', unit: 'V', colour: AMBER, values: supply },
      { id: 'out', label: 'Voltage out', unit: 'V', colour: BLUE, values: out },
      { id: 'first', label: 'Current in', unit: 'A', colour: AMBER, values: first },
      { id: 'second', label: 'Current out', unit: 'A', colour: BLUE, values: second },
      { id: 'flux', label: 'Flux in the core', unit: 'mWb', colour: VIOLET, values: flux },
    ],
  };
}

export interface TransformerNumbers {
  /** Root mean square, over whole cycles; for a steady supply, once it has settled. */
  voltsIn: number;
  voltsOut: number;
  ampsIn: number;
  ampsOut: number;
  powerIn: number;
  powerOut: number;
}

export function transformerNumbers(s: Settings): TransformerNumbers {
  const { n, is } = reader(s);
  const dc = is('supply', 'dc');
  const period = dc ? 0.4 : 1 / n('frequency');
  const run = runTransformer(s, dc ? 0.4 : 3 * period);
  const count = run.times.length;
  const from = dc ? Math.round(count * 0.9) : Math.round((count - 1) / 3);
  const get = (id: string) => run.series.find((x) => x.id === id)!.values;
  const mean = (f: (i: number) => number) => {
    let total = 0;
    for (let i = from; i < count - 1; i++) total += f(i);
    return total / (count - 1 - from);
  };
  const [v1, v2, i1, i2] = [get('supply'), get('out'), get('first'), get('second')];
  return {
    voltsIn: Math.sqrt(mean((i) => v1[i] ** 2)),
    voltsOut: Math.sqrt(mean((i) => v2[i] ** 2)),
    ampsIn: Math.sqrt(mean((i) => i1[i] ** 2)),
    ampsOut: Math.sqrt(mean((i) => i2[i] ** 2)),
    powerIn: mean((i) => v1[i] * i1[i]),
    powerOut: mean((i) => v2[i] * i2[i]),
  };
}

// ------------------------------------------------------------------ the grid

export const HOUSE_VOLTS = 230;

export interface GridNumbers {
  /** Kilovolts sent, and arriving at the far end of the cables. */
  sent: number;
  arriving: number;
  /** Amps in the cables, and amps out of the power station. */
  amps: number;
  stationAmps: number;
  /** Megawatts. */
  generated: number;
  wasted: number;
  delivered: number;
  stepUp: number;
  stepDown: number;
  /** The cables cannot carry that much power at this voltage, whatever is generated. */
  impossible: boolean;
}

/**
 * The town takes the power it needs, so the current is whatever satisfies
 * (V − IR) I = P. Below a certain voltage nothing does: turning the current up
 * loses more in the cables than it delivers.
 */
export function gridNumbers(s: Settings): GridNumbers {
  const { n } = reader(s);
  const v = n('line') * 1000;
  const r = n('cables');
  const p = n('power') * 1e6;
  const inside = v * v - 4 * r * p;
  const impossible = inside < 0;
  const amps = impossible ? v / (2 * r) : (2 * p) / (v + Math.sqrt(inside));
  const wasted = amps * amps * r;
  const arriving = v - amps * r;
  return {
    sent: v / 1000,
    arriving: arriving / 1000,
    amps,
    stationAmps: (amps * v) / (n('generated') * 1000),
    generated: (v * amps) / 1e6,
    wasted: wasted / 1e6,
    delivered: (arriving * amps) / 1e6,
    stepUp: n('line') / n('generated'),
    stepDown: arriving / HOUSE_VOLTS,
    impossible,
  };
}

// ------------------------------------------------------------------ all of them

/** How long each is worth watching, and how much slower than life. */
export const PLAYING: Record<MachineView, { seconds: number; speed: number }> = {
  wire: { seconds: 10, speed: 1 },
  coil: { seconds: 2, speed: 0.2 },
  induce: { seconds: 3, speed: 0.5 },
  speaker: { seconds: 0.02, speed: 0.002 },
  transformer: { seconds: 0.08, speed: 0.01 },
  grid: { seconds: 10, speed: 1 },
};

export function runMachine(s: Settings, seconds: number): MachineRun | null {
  switch (s.view) {
    case 'coil':
      return runCoil(s, seconds);
    case 'induce':
      return runInduction(s, seconds);
    case 'speaker':
      return runSpeaker(s, seconds);
    case 'transformer':
      return runTransformer(s, seconds);
    default:
      return null;
  }
}

/** What is charted unless somebody says otherwise. */
export const CHARTED = [
  'coil.turning',
  'coil.speed',
  'coil.output',
  'induce.voltage',
  'speaker.current',
  'speaker.moved',
  'speaker.voltage',
  'transformer.supply',
  'transformer.out',
];

/** What a dial turns: one setting of the machine on show. */
export function machineDial(s: Settings, id: string): { spec: SettingSpec; value: number; set: (v: number) => Record<string, number> } | null {
  const spec = settingsShown(s).find((v) => settingKey(s.view, v.key) === id);
  if (!spec) return null;
  return { spec, value: s.values[id] ?? spec.default, set: (v) => ({ ...s.values, [id]: v }) };
}
