import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../core/store';
import type { HeatConfig, TabState, Viewport } from '../core/types';
import { extendRun, MATCHED, matchedPower, rewindRun, startRun, steadyRun, type BoxRun } from '../core/physics/boxRun';
import {
  balance,
  bondsEach,
  foundAt,
  heating,
  powerAt,
  radiation,
  sampleAt,
  steadyFlow,
  STEFAN,
  throughWall,
  WALL_BY_ID,
  YEAR,
  type Condition,
  type Heating,
  type HeatingSetup,
  type Lagging,
  type Programme,
  type Substance,
  type SubstanceId,
  type WallId,
} from '../core/physics/heating';
import { HEAT_VIEWS, type HeatView } from '../core/physics/heatViews';
import type { BoxSpec } from '../core/physics/particles';
import type { AnalyticResult } from '../core/physics/analytic';
import { Plot2D } from '../components/plot/Plot2D';
import { usePlot2DRef } from '../components/shell/PlotContext';
import { SandboxLayout } from '../components/sandbox/SandboxLayout';
import type { Trace } from '../components/sandbox/ProbePlot';
import { useSquareScales } from '../components/sandbox/useSquareScales';
import { NOTHING, useViewedInstruments, type Picture, type Reading } from '../components/sandbox/ViewedInstruments';
import { ViewedPanel } from '../components/sandbox/ViewedPanel';
import type { Layer, PlotScene } from '../plot/scene';
import { toCsv } from '../core/serialize';
import { threeFigures } from './circuitUnits';
import { words } from './drawing';
import { APART, bench, container, energyText, INFRARED, LIGHT, litPlate, MOVING, particles, planet, plate, room, speedKey, stores } from './heatDrawing';

/* Heat, from both ends: particles that attract one another and so melt and boil
 * when they are warmed, and the joules, degrees and kilograms of the real thing. */

/** Moments of the particles for each second of the clock. */
const PACE = 40;

const FRAMES: Record<HeatView, Viewport> = {
  states: { xMin: -1, xMax: 48, yMin: -4, yMax: 32 },
  box: { xMin: -1.5, xMax: 33.5, yMin: -4, yMax: 25 },
  heater: { xMin: 0, xMax: 42, yMin: 1, yMax: 41 },
  wall: { xMin: -0.4, xMax: 38.4, yMin: -1, yMax: 31.5 },
  plate: { xMin: -14.5, xMax: 11, yMin: -9, yMax: 9 },
  earth: { xMin: -14, xMax: 14, yMin: -7.8, yMax: 9 },
};
const WITH_PARTICLES: Viewport = { xMin: 0, xMax: 69.5, yMin: 1, yMax: 41 };

export const HEAT_CLOCKS: Record<HeatView, { seconds: number; speed: number }> = {
  states: { seconds: 20, speed: 1 },
  box: { seconds: 60, speed: 1 },
  heater: { seconds: 900, speed: 30 },
  wall: { seconds: 24, speed: 1 },
  plate: { seconds: 40, speed: 1 },
  earth: { seconds: 30, speed: 1 },
};

const RED = '#f87171';
const GREEN = '#34d399';
const AMBER = '#fbbf24';
const BLUE = '#38bdf8';

const num = (cfg: HeatConfig, key: string): number => cfg.values[`${cfg.view}.${key}`];
const pick = (cfg: HeatConfig, key: string): string => cfg.choices[`${cfg.view}.${key}`];

// ------------------------------------------------------------------ the runs

const BOX = (count: number, width: number, height: number): BoxSpec => ({ count, width, height, lid: null, grip: 3.5, gravity: 0.05, start: 0, seed: 3 });

/** The three temperatures: well below melting, a little above, and well above boiling. */
const THREE = [
  { name: 'Solid', temperature: 0.14 },
  { name: 'Liquid', temperature: 0.55 },
  { name: 'Gas', temperature: 1.6 },
];
const JAR = { width: 14, height: 28, apart: 16.3 };

function setupOf(cfg: HeatConfig, duration: number): HeatingSetup {
  return {
    substance: pick(cfg, 'substance') as SubstanceId,
    mass: Math.max(0.001, num(cfg, 'mass')),
    power: Math.max(0, num(cfg, 'power')),
    start: num(cfg, 'start'),
    room: num(cfg, 'room'),
    lagging: pick(cfg, 'lagging') as Lagging,
    programme: pick(cfg, 'programme') as Programme,
    slow: num(cfg, 'slow') >= 0.5,
    duration,
  };
}

/** Something that goes straight from solid to gas has an attraction too short to hold a liquid. */
const JAR_OF = (s: Substance): BoxSpec => ({ count: 80, width: 20, height: 20, lid: 0.1, grip: s.melts === s.boils ? 9 : 3.5, gravity: 0.03, start: 0, seed: 5 });

const wallSetup = (cfg: HeatConfig, side: 'A' | 'B', hours: number) => ({
  material: pick(cfg, `material${side}`) as WallId,
  thickness: Math.max(0.001, num(cfg, `thickness${side}`) / 100),
  indoors: num(cfg, 'indoors'),
  outdoors: num(cfg, 'outdoors'),
  heated: pick(cfg, 'heating') === 'on',
  duration: hours * 3600,
});

const balanceSetup = (cfg: HeatConfig, seconds: number) => ({
  what: cfg.view === 'earth' ? ('earth' as const) : ('plate' as const),
  absorbs: (cfg.values['plate.absorbs'] ?? 90) / 100,
  light: num(cfg, 'light'),
  room: cfg.values['plate.room'] ?? 20,
  reflects: (cfg.values['earth.reflects'] ?? 30) / 100,
  air: (cfg.values['earth.air'] ?? 78) / 100,
  start: num(cfg, 'start'),
  duration: seconds * (cfg.view === 'earth' ? YEAR : 60),
});

/** Runs of particles are kept while nothing that shapes them changes. The heater is
 * not one of those things: turning it starts from where the particles are. */
function useParticles(cfg: HeatConfig, heated: Heating | null, t: number, tMax: number): { runs: BoxRun[]; frame: number; ready: boolean } {
  const held = useRef<{ key: string; runs: BoxRun[]; heater: number } | null>(null);
  const [, bump] = useState(0);
  const heater = cfg.view === 'box' ? num(cfg, 'heater') : 0;
  const matched = heated && pick(cfg, 'show') === 'both' ? heated : null;
  const key = cfg.view === 'states' || cfg.view === 'box' ? `${cfg.view} ${num(cfg, 'count')}` : matched ? JSON.stringify(matched.setup) : '';
  const frame = matched ? Math.round((t / tMax) * MATCHED) : Math.round(t * PACE);

  if (!held.current || held.current.key !== key) {
    const count = Math.max(2, Math.min(400, Math.round(cfg.view === 'heater' ? 80 : (num(cfg, 'count') ?? 50))));
    const runs =
      key === ''
        ? []
        : cfg.view === 'states'
          ? THREE.map((s) => steadyRun(BOX(count, JAR.width, JAR.height), s.temperature))
          : cfg.view === 'box'
            ? [startRun(BOX(count, 22, 22), 0.2)]
            : [startRun(JAR_OF(matched!.substance), bondsEach(matched!.substance, foundAt(matched!.substance, matched!.setup.start)))];
    held.current = { key, runs, heater };
  }
  const { runs } = held.current;
  if (held.current.heater !== heater) {
    // What has already happened stays as it was; what comes next is different.
    runs.forEach((run) => rewindRun(run, frame));
    held.current.heater = heater;
  }
  const power = useMemo(() => (matched ? matchedPower(matched, 80) : () => heater), [matched, heater]);
  let ready = true;
  for (const run of runs) ready = extendRun(run, frame + 1, power, 24) && ready;

  useEffect(() => {
    if (ready) return undefined;
    const id = requestAnimationFrame(() => bump((n) => n + 1));
    return () => cancelAnimationFrame(id);
  });
  return { runs, frame, ready };
}

// ------------------------------------------------------------------ surface

export function HeatSurface({ tab }: { tab: TabState }) {
  const cfg = tab.heat;
  const { t, tMax } = tab.timeline;
  const setHeat = useStore((s) => s.setHeat);
  const setViewport = useStore((s) => s.setViewport);
  const fitViewport = useStore((s) => s.fitViewport);
  const plotRef = usePlot2DRef();
  const beside = cfg.view === 'heater' && pick(cfg, 'show') === 'both';

  useEffect(() => {
    fitViewport(beside ? WITH_PARTICLES : FRAMES[cfg.view]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cfg.view, beside, tab.id]);
  useSquareScales(plotRef, tab.viewport, true, 'contain');

  const settings = JSON.stringify([cfg.view, cfg.values, cfg.choices, tMax]);
  /* eslint-disable react-hooks/exhaustive-deps */
  const heated = useMemo(() => (cfg.view === 'heater' ? heating(setupOf(cfg, tMax)) : null), [settings]);
  const walls = useMemo(() => (cfg.view === 'wall' ? (['A', 'B'] as const).map((side) => throughWall(wallSetup(cfg, side, tMax))) : null), [settings]);
  const lit = useMemo(() => (cfg.view === 'plate' || cfg.view === 'earth' ? balance(balanceSetup(cfg, tMax)) : null), [settings]);
  /* eslint-enable react-hooks/exhaustive-deps */
  const { runs, frame } = useParticles(cfg, heated, t, tMax);

  let picture: Picture;
  if (cfg.view === 'states') picture = pictureOfStates(cfg, runs, frame);
  else if (cfg.view === 'box') picture = pictureOfBox(cfg, runs[0], frame, tMax);
  else if (heated) picture = pictureOfHeater(cfg, heated, beside ? runs[0] : null, frame, t);
  else if (walls) picture = pictureOfWalls(cfg, walls, t, tMax);
  else picture = pictureOfBalance(cfg, lit!, t, tMax);

  const scene: PlotScene = { viewport: tab.viewport, layers: picture.layers, showGrid: false, showMinorGrid: false, showAxes: false, ticksX: [], ticksY: [] };
  const instruments = useViewedInstruments({ cfg, views: HEAT_VIEWS, picture, onChange: setHeat, explain: () => explain(cfg), hidden: hiddenIn(cfg) });

  return (
    <SandboxLayout
      storageKey="heat"
      canvas={<Plot2D ref={plotRef} scene={scene} onViewportChange={setViewport} showCrosshair={false} readout={() => null} />}
      instruments={instruments}
    />
  );
}

function pictureOfStates(cfg: HeatConfig, runs: BoxRun[], frame: number): Picture {
  const layers: Layer[] = [];
  const spread: number[] = [];
  THREE.forEach((s, i) => {
    const run = runs[i];
    const f = run.frames[Math.min(frame, run.frames.length - 1)];
    const x = i * JAR.apart;
    layers.push(...container(x, 0, JAR.width, JAR.height, null), ...particles(f, x, 0, 1), words(x + JAR.width / 2, JAR.height + 1.4, s.name, '#f8fafc', 16, true));
    spread.push(i === 2 ? JAR.width * JAR.height : covered(f.x, f.y));
  });
  layers.push(...speedKey(21, -2.4, 1));
  const count = Math.round(num(cfg, 'count'));
  const packed = spread.map((a) => (100 * count) / a);
  return {
    ...NOTHING,
    layers,
    readings: [
      { label: 'Particles in each box', value: `${count}, so the same mass` },
      ...THREE.map((s, i) => ({ label: `${s.name}, in 10 × 10`, value: `about ${Math.round(packed[i])}` })),
      { label: 'Gas is thinner by', value: `${threeFigures(packed[0] / packed[2])} times here` },
    ],
  };
}

/** How much of the floor they cover between them, gaps between neighbours and all. */
function covered(x: Float64Array, y: Float64Array): number {
  const step = 0.25;
  const near = 0.62 ** 2;
  let count = 0;
  for (let a = 0; a < 80; a++) {
    for (let b = 0; b < 80; b++) {
      const px = (a + 0.5) * step;
      const py = (b + 0.5) * step;
      for (let i = 0; i < x.length; i++) {
        if ((x[i] - px) ** 2 + (y[i] - py) ** 2 < near) {
          count++;
          break;
        }
      }
    }
  }
  return count * step * step;
}

function pictureOfBox(cfg: HeatConfig, run: BoxRun, frame: number, tMax: number): Picture {
  const last = Math.min(frame, run.frames.length - 1);
  const f = run.frames[last];
  const n = f.x.length;
  const heater = num(cfg, 'heater');
  // Averaged over the last second, as a thermometer would. The picture is not.
  const over = (key: 'kinetic' | 'potential', k: number) => {
    let sum = 0;
    const from = Math.max(0, k - PACE);
    for (let j = from; j <= k; j++) sum += run.frames[j][key];
    return sum / (k - from + 1);
  };
  const start = run.frames[0];
  const began = start.kinetic + start.potential - run.still;
  const layers = [
    ...container(0, 0, 22, 22, null),
    ...particles(f, 0, 0, 1),
    ...plate(0, 0, 22, heater / 5),
    ...stores(25.2, 2.4, 17, 5.6 * n, { moving: f.kinetic, apart: Math.max(0, f.potential - run.still), began, supplied: f.supplied }),
    words(29.2, 21.8, 'kinetic', MOVING, 12, true),
    words(29.2, 20.6, 'potential', APART, 12, true),
    ...speedKey(8.4, 23.4, 1),
  ];
  const points = 240;
  const count = Math.max(2, Math.min(points, Math.floor((last / (tMax * PACE)) * points) + 1));
  const at = Array.from({ length: count }, (_, i) => Math.min(last, Math.round((i / Math.max(1, count - 1)) * last)));
  const xs = Float64Array.from(at, (k) => k / PACE);
  const trace = (id: string, label: string, colour: string, of: (k: number) => number): Trace => ({ id, label, unit: 'bonds', colour, xs, ys: Float64Array.from(at, of) });
  return {
    ...NOTHING,
    layers,
    readings: [
      { label: 'Particles', value: `${n}, always` },
      { label: 'Average kinetic', value: `${(over('kinetic', last) / n).toFixed(2)} bonds each` },
      { label: 'Touching each', value: `${f.touching.toFixed(1)} others` },
      { label: f.supplied >= 0 ? 'Heat supplied' : 'Heat taken away', value: `${Math.abs(f.supplied).toFixed(0)} bonds` },
      { label: 'Internal energy', value: `${(f.kinetic + f.potential - run.still).toFixed(0)} bonds` },
    ],
    charts: [
      {
        traces: [
          trace('moving', 'Kinetic: how fast they move', MOVING, (k) => over('kinetic', k)),
          trace('apart', 'Potential: how far they are pulled apart', APART, (k) => Math.max(0, over('potential', k) - run.still)),
        ],
        xLabel: 'time (s)',
        xRange: [0, tMax],
        yRange: [0, 3.4 * n],
        cursor: last / PACE,
      },
    ],
  };
}

function stateOf(s: Substance, c: Condition, cooling: boolean): string {
  const [solid, liquid, gas] = s.states;
  const percent = (v: number) => `${Math.round(100 * v)}%`;
  if (s.melts === s.boils && c.boiled > 0 && c.boiled < 1) return `${cooling ? 'turning solid' : 'subliming'}: ${percent(c.boiled)} is gas`;
  if (c.boiled >= 1) return gas;
  if (c.boiled > 0) return cooling ? `condensing: ${percent(1 - c.boiled)} is ${liquid}` : `boiling: ${percent(c.boiled)} is ${gas}`;
  if (c.melted >= 1) return liquid;
  if (c.melted > 0) return cooling ? `freezing: ${percent(1 - c.melted)} is ${solid}` : `melting: ${percent(c.melted)} is ${liquid}`;
  return solid;
}

function pictureOfHeater(cfg: HeatConfig, run: Heating, jar: BoxRun | null, frame: number, t: number): Picture {
  const { setup, substance: s } = run;
  const { duration } = setup;
  const at = (ys: Float64Array) => sampleAt(ys, t, duration);
  const now = { temperature: at(run.temperature), melted: at(run.melted), boiled: at(run.boiled) };
  const supplied = at(run.supplied);
  const lost = at(run.lost);
  const later = Math.min(duration, t + duration / 1200);
  const losing = later > t ? (sampleAt(run.lost, later, duration) - lost) / (later - t) : 0;
  const lowest = Math.min(setup.start, setup.room, ...run.temperature);
  const highest = Math.max(setup.start, setup.room, ...run.temperature);
  const pad = Math.max(5, 0.08 * (highest - lowest));
  const power = powerAt(setup, Math.min(t, duration * 0.99999));
  const layers = bench(run, { ...now, supplied, losing, power }, t, lowest - pad, highest + pad, jar !== null);
  if (jar) {
    const f = jar.frames[Math.min(frame, jar.frames.length - 1)];
    const scale = 1.22;
    const [x, y] = [44, 5];
    layers.push(
      ...container(x, y, 20 * scale, 26 * scale, f.lid * scale),
      ...particles(f, x, y, scale, 25.5),
      ...plate(x, y, 20 * scale, power === 0 ? 0 : Math.sign(power) * 0.8),
      ...speedKey(x + 9, y + 27.6 * scale, 1.2),
    );
  }

  const energy = pick(cfg, 'against') === 'energy' && setup.programme === 'heat';
  const kilo = run.supplied[run.supplied.length - 1] >= 2000 ? 1000 : 1;
  const xs = energy ? run.supplied.map((v) => v / kilo) : run.time.map((v) => v / 60);
  const upTo = Math.max(2, Math.round((t / duration) * (run.time.length - 1)) + 1);
  const rise = now.temperature - setup.start;
  const plain = now.melted === (setup.start >= s.melts ? 1 : 0) && now.boiled === (setup.start >= s.boils ? 1 : 0);
  const readings: Reading[] = [
    { label: 'State', value: stateOf(s, now, power < 0) },
    { label: 'Temperature', value: `${now.temperature.toFixed(1)} °C` },
    { label: supplied < 0 ? 'Energy taken away' : 'Energy supplied', value: energyText(Math.abs(supplied)) },
    ...(setup.lagging === 'perfect' ? [] : [{ label: lost < 0 ? 'Gained from the room' : 'Lost to the room', value: energyText(Math.abs(lost)) }]),
    ...(plain && Math.abs(rise) >= 1 ? [{ label: 'E ÷ (m × Δθ)', value: `${threeFigures(supplied / (setup.mass * rise))} J/kg °C` }] : []),
    ...(now.melted > 0 && now.melted < 1 && s.melts !== s.boils ? [{ label: `Mass of ${s.states[1]}`, value: `${threeFigures(now.melted * setup.mass)} kg` }] : []),
    ...(now.boiled > 0 && now.boiled < 1 ? [{ label: `Mass of ${s.states[2]}`, value: `${threeFigures(now.boiled * setup.mass)} kg` }] : []),
  ];
  return {
    layers,
    readings,
    charts: [
      {
        traces: [{ id: 'temperature', label: 'Temperature', unit: '°C', colour: RED, xs: xs.slice(0, upTo), ys: run.temperature.slice(0, upTo) }],
        xLabel: energy ? `energy supplied (${kilo === 1000 ? 'kJ' : 'J'})` : 'time (minutes)',
        xRange: [0, xs[xs.length - 1]],
        yRange: [lowest - pad, highest + pad],
        cursor: xs[upTo - 1],
      },
    ],
    columns: [
      { id: 'time', label: 'Time', unit: 's', plain: true, colour: BLUE },
      { id: 'energy', label: 'Energy supplied', unit: 'J', plain: true, colour: AMBER },
      { id: 'temperature', label: 'Temperature', unit: '°C', plain: true, colour: RED },
    ],
    now: { time: Math.round(t), energy: Math.round(supplied), temperature: Math.round(10 * now.temperature) / 10 },
  };
}

function pictureOfWalls(cfg: HeatConfig, walls: ReturnType<typeof throughWall>[], hours: number, tMax: number): Picture {
  const k = Math.round((hours / tMax) * (walls[0].time.length - 1));
  const { indoors, outdoors } = walls[0].setup;
  const low = Math.min(indoors, outdoors);
  const high = Math.max(indoors, outdoors);
  const span = Math.max(4, high - low);
  const heated = pick(cfg, 'heating') === 'on';
  const layers = [...room(walls[0], k, 16.6, 'A', low, low + span, 12.6), ...room(walls[1], k, 0, 'B', low, low + span, 12.6)];
  const xs = walls[0].time.map((v) => v / 3600);
  const colours = [AMBER, GREEN];
  const name = (i: number) => `${i ? 'B' : 'A'}: ${threeFigures(num(cfg, i ? 'thicknessB' : 'thicknessA'))} cm of ${WALL_BY_ID.get(walls[i].setup.material)!.name.toLowerCase()}`;
  const conducts = (i: number) => WALL_BY_ID.get(walls[i].setup.material)!.conducts;
  return {
    layers,
    readings: [
      ...walls.map((w, i) => ({ label: `Through wall ${i ? 'B' : 'A'}`, value: `${threeFigures(w.power[k])} W for each m²` })),
      ...walls.map((_, i) => ({ label: `Conductivity of ${i ? 'B' : 'A'}`, value: `${conducts(i)} W/m °C` })),
      ...(heated ? [] : walls.map((w, i) => ({ label: `Behind wall ${i ? 'B' : 'A'}`, value: `${w.indoors[k].toFixed(1)} °C` }))),
    ],
    // With the heating on the room stays as it is, and there is nothing to plot.
    charts: heated
      ? []
      : [
          {
            traces: walls.map((w, i) => ({ id: `room${i}`, label: name(i), unit: '°C indoors', colour: colours[i], xs, ys: w.indoors })),
            xLabel: 'time (hours)',
            xRange: [0, tMax],
            yRange: [low - 0.06 * span, low + 1.06 * span],
            cursor: hours,
          },
        ],
    columns: heated
      ? [
          { id: 'thickness', label: 'Thickness of A', unit: 'cm', plain: true, colour: BLUE },
          { id: 'conductivity', label: 'Conductivity of A', unit: 'W/m °C', plain: true, colour: AMBER },
          { id: 'rate', label: 'Rate through each m²', unit: 'W', plain: true, colour: RED },
        ]
      : [],
    now: { thickness: num(cfg, 'thicknessA'), conductivity: conducts(0), rate: Math.round(10 * steadyFlow(walls[0].setup.material, walls[0].setup.thickness, indoors - outdoors)) / 10 },
  };
}

function pictureOfBalance(cfg: HeatConfig, run: ReturnType<typeof balance>, t: number, tMax: number): Picture {
  const { duration } = run.setup;
  const seconds = (t / tMax) * duration;
  const celsius = sampleAt(run.temperature, seconds, duration);
  const now = radiation(run.setup, celsius);
  const earth = cfg.view === 'earth';
  const glow = STEFAN * (celsius + 273.15) ** 4;
  const xs = run.time.map((v) => (v / duration) * tMax);
  const upTo = Math.max(2, Math.round((t / tMax) * (xs.length - 1)) + 1);
  const most = Math.max(...run.absorbed, ...run.emitted);
  const low = Math.min(...run.temperature, run.settles);
  const high = Math.max(...run.temperature, run.settles);
  const pad = Math.max(1, 0.1 * (high - low));
  const cut = (ys: Float64Array) => ys.slice(0, upTo);
  return {
    ...NOTHING,
    layers: earth ? planet(run, celsius, now, glow, t) : litPlate(run, celsius, now, t),
    readings: [
      { label: 'Temperature', value: `${celsius.toFixed(1)} °C` },
      { label: 'Radiation absorbed', value: `${now.absorbed.toFixed(0)} W/m²` },
      { label: earth ? 'Out to space' : 'Radiation emitted', value: `${now.emitted.toFixed(0)} W/m²` },
      { label: 'It will settle at', value: `${run.settles.toFixed(1)} °C` },
    ],
    charts: [
      {
        traces: [
          { id: 'in', label: 'Absorbed', unit: 'W/m²', colour: LIGHT, xs: cut(xs), ys: cut(run.absorbed) },
          { id: 'out', label: 'Emitted', unit: 'W/m²', colour: INFRARED, xs: cut(xs), ys: cut(run.emitted) },
        ],
        xLabel: earth ? 'time (years)' : 'time (minutes)',
        xRange: [0, tMax],
        yRange: [0, most * 1.1],
        cursor: t,
      },
      {
        traces: [{ id: 'celsius', label: 'Temperature', unit: '°C', colour: GREEN, xs: cut(xs), ys: cut(run.temperature) }],
        xLabel: earth ? 'time (years)' : 'time (minutes)',
        xRange: [0, tMax],
        yRange: [low - pad, high + pad],
        cursor: t,
      },
    ],
  };
}

// ------------------------------------------------------------------ words

function explain(cfg: HeatConfig): AnalyticResult {
  const plain = { quantities: [], overlay: null };
  switch (cfg.view) {
    case 'states':
    case 'box':
      return {
        ...plain,
        title: cfg.view === 'box' ? 'Where the heat goes' : 'Mass and volume',
        equations: cfg.view === 'box' ? [String.raw`\text{internal energy} = \text{kinetic} + \text{potential}`, String.raw`\text{change} = \text{heat supplied}`] : [String.raw`\rho = \frac{m}{V}`],
        caveat:
          'Every push and pull between the particles is worked out, and nothing tells them when to melt. But it is a flat world of a few dozen particles: a real gas is about a thousand times less dense than its liquid, not ten, and real melting happens at one sharp temperature, where this is spread over a range. A bond here is the energy it takes to part one pair.',
      };
    case 'heater':
      return {
        ...plain,
        title: 'Energy to warm, melt and boil',
        equations: [String.raw`\Delta E = m\,c\,\Delta\theta`, String.raw`E = m\,L`, String.raw`E = P\,t`],
        caveat:
          'Specific heat capacities are data-sheet values, taken as the same at every temperature, and the substance is the same temperature all through. Heat lost to the room is ten watts from each square metre for each degree, or one and a half through foam. The particles are a flat model given the same share of each stage of warming, melting and boiling as the real thing has had; the thermometer is the real thing’s.',
      };
    case 'wall':
      return {
        ...plain,
        title: 'Through a wall',
        equations: [String.raw`\frac{P}{A} = \frac{\Delta\theta}{R_{\text{air}} + d/k}`, String.raw`R_{\text{air}} = 0.17\ \text{m}^2\,{}^\circ\text{C/W}`],
        caveat: 'Heat leaves only through the wall: no windows, roof or draughts. The still air against each face counts too, which is why even a sheet of copper is not quite no wall at all. Each square metre of wall has 100 kJ/°C of room behind it.',
      };
    case 'plate':
      return {
        ...plain,
        title: 'Absorbing and emitting',
        equations: [String.raw`\text{emitted} = 2\,\varepsilon\,\sigma T^4`, String.raw`\text{absorbed} = \varepsilon\,(S + 2\sigma T_0^4)`],
        caveat: 'A good absorber is just as good an emitter, so a shiny plate and a black one end up equally hot here; the black one gets there sooner. That is only so with no air to carry heat away, which this leaves out.',
      };
    default:
      return {
        ...plain,
        title: 'The balance for a planet',
        equations: [String.raw`(1-a)\frac{S}{4} = \left(1-\tfrac{\varepsilon}{2}\right)\sigma T^4`],
        caveat: 'One temperature for the whole Earth and one layer of air, which sends half of what it catches back down. Real air is many layers, and warmer air holds more water vapour, which this leaves out, so it shows which way things go and roughly how far. The seventy metres of sea that have to warm up set the years.',
      };
  }
}

// ------------------------------------------------------------------ panel

const hiddenIn = (cfg: HeatConfig) => (key: string): boolean => {
  if (cfg.view !== 'heater') return false;
  if (key === 'room') return pick(cfg, 'lagging') === 'perfect';
  if (key === 'against') return pick(cfg, 'programme') !== 'heat';
  return false;
};

export function HeatPanel({ tab }: { tab: TabState }) {
  const setHeat = useStore((s) => s.setHeat);
  return <ViewedPanel tab={tab} cfg={tab.heat} views={HEAT_VIEWS} onChange={setHeat} clocks={HEAT_CLOCKS} frames={FRAMES} hidden={hiddenIn(tab.heat)} />;
}

// ------------------------------------------------------------------ export

export function heatCsv(tab: TabState): string | null {
  const cfg = tab.heat;
  const { tMax } = tab.timeline;
  const every = <T,>(rows: T[], n: number) => rows.filter((_, i) => i % n === 0);
  if (cfg.view === 'heater') {
    const run = heating(setupOf(cfg, tMax));
    return toCsv(['time (s)', 'energy supplied (J)', 'temperature (°C)', 'melted', 'boiled'], every(Array.from(run.time, (v, i) => [v, run.supplied[i], run.temperature[i], run.melted[i], run.boiled[i]]), 4));
  }
  if (cfg.view === 'wall') {
    const [a, b] = (['A', 'B'] as const).map((side) => throughWall(wallSetup(cfg, side, tMax)));
    return toCsv(['time (hours)', 'indoors A (°C)', 'indoors B (°C)', 'A (W/m²)', 'B (W/m²)'], every(Array.from(a.time, (v, i) => [v / 3600, a.indoors[i], b.indoors[i], a.power[i], b.power[i]]), 4));
  }
  if (cfg.view === 'plate' || cfg.view === 'earth') {
    const run = balance(balanceSetup(cfg, tMax));
    return toCsv([cfg.view === 'earth' ? 'time (years)' : 'time (minutes)', 'temperature (°C)', 'absorbed (W/m²)', 'emitted (W/m²)'], every(Array.from(run.time, (v, i) => [(v / run.setup.duration) * tMax, run.temperature[i], run.absorbed[i], run.emitted[i]]), 4));
  }
  if (cfg.view === 'box') {
    const run = startRun(BOX(Math.round(num(cfg, 'count')), 22, 22), 0.2);
    const heater = num(cfg, 'heater');
    extendRun(run, Math.round(tMax * PACE) + 1, () => heater);
    return toCsv(['time (s)', 'heat supplied (bonds)', 'kinetic (bonds)', 'potential (bonds)', 'neighbours'], every(run.frames.map((f, i) => [i / PACE, f.supplied, f.kinetic, f.potential - run.still, f.touching]), 20));
  }
  return null;
}

