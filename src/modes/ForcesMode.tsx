import { useEffect, useMemo } from 'react';
import { useStore } from '../core/store';
import type { ForcesConfig, TabState, Viewport } from '../core/types';
import { ATMOSPHERE, atRest, G as FIELD, LIQUID_BY_ID, pressureAt, release, restsAt, SOLID_BY_ID, upthrustAt, weightOf, type Block, type LiquidId, type SolidId } from '../core/physics/fluids';
import { AU, CENTRE_BY_ID, circular, followOrbit, period, type Centre } from '../core/physics/orbit';
import { effortFor, gears, moments, swing, type Beam, type LeverKind } from '../core/physics/turning';
import { FORCE_VIEWS, type ForceView } from '../core/physics/forceViews';
import type { AnalyticResult } from '../core/physics/analytic';
import { Plot2D } from '../components/plot/Plot2D';
import { usePlot2DRef } from '../components/shell/PlotContext';
import { SandboxLayout } from '../components/sandbox/SandboxLayout';
import { useSquareScales } from '../components/sandbox/useSquareScales';
import { NOTHING, useViewedInstruments, type Picture } from '../components/sandbox/ViewedInstruments';
import { ViewedPanel } from '../components/sandbox/ViewedPanel';
import type { PlotScene } from '../plot/scene';
import { toCsv } from '../core/serialize';
import { threeFigures } from './circuitUnits';
import { AMBER, beam, BLUE, floating, gearing, GREEN, lever, orbiting, tank } from './forceDrawing';

/* Forces that turn things, hold things up, and keep things going round. */

const FRAMES: Record<ForceView, Viewport> = {
  beam: { xMin: -63, xMax: 63, yMin: -42, yMax: 32 },
  lever: { xMin: -102, xMax: 180, yMin: -64, yMax: 118 },
  gears: { xMin: -5.6, xMax: 5.6, yMin: -5.4, yMax: 4.6 },
  tank: { xMin: -0.7, xMax: 5.1, yMin: -1.2, yMax: 2.4 },
  float: { xMin: -66, xMax: 66, yMin: -106, yMax: 40 },
  orbit: { xMin: -1.32, xMax: 1.32, yMin: -1.26, yMax: 1.26 },
};

export const FORCE_CLOCKS: Record<ForceView, { seconds: number; speed: number }> = {
  beam: { seconds: 6, speed: 1 },
  lever: { seconds: 12, speed: 1 },
  gears: { seconds: 60, speed: 1 },
  tank: { seconds: 20, speed: 1 },
  float: { seconds: 8, speed: 1 },
  orbit: { seconds: 40, speed: 1 },
};
/** Seconds of the clock for one lap of a circle. */
const LAP = 10;

const num = (cfg: ForcesConfig, key: string): number => cfg.values[`${cfg.view}.${key}`];
const pick = (cfg: ForcesConfig, key: string): string => cfg.choices[`${cfg.view}.${key}`];

const hiddenIn = (cfg: ForcesConfig) => (key: string): boolean => {
  if (cfg.view === 'orbit') return key === (pick(cfg, 'round') === 'sun' ? 'earthAt' : 'sunAt');
  if (cfg.view === 'beam') return (key === 'secondAt' && !(num(cfg, 'second') > 0)) || (key === 'middle' && !(num(cfg, 'beam') > 0));
  return false;
};

// ------------------------------------------------------------------ turning

function beamOf(cfg: ForcesConfig): Beam {
  const positive = (key: string) => Math.max(0, num(cfg, key));
  return {
    loads: [
      { force: positive('left'), at: -positive('leftAt') },
      { force: positive('right'), at: positive('rightAt') },
      { force: positive('second'), at: positive('secondAt') },
    ],
    weight: positive('beam'),
    middle: positive('beam') > 0 ? Math.max(-49, Math.min(49, num(cfg, 'middle'))) : 0,
    half: 50,
  };
}

function pictureOfBeam(cfg: ForcesConfig, path: Float64Array, t: number): Picture {
  const b = beamOf(cfg);
  const { clockwise, anticlockwise } = moments(b);
  const say = (n: number) => `${threeFigures(n / 100)} N m`;
  const [l, r, s] = b.loads;
  const part = (h: { force: number; at: number }) => `${threeFigures(h.force)} N × ${threeFigures(Math.abs(h.at) / 100)} m`;
  const off = clockwise - anticlockwise;
  const level = Math.abs(off) < 0.004 * Math.max(1, clockwise + anticlockwise);
  return {
    ...NOTHING,
    layers: beam(b, path[Math.min(path.length - 1, Math.round(t * 100))]),
    readings: [
      { label: 'Anticlockwise', value: `${l.force > 0 && !(b.weight > 0 && b.middle < 0) ? `${part(l)} = ` : ''}${say(anticlockwise)}` },
      { label: 'Clockwise', value: `${r.force > 0 && !(s.force > 0) && !(b.weight > 0 && b.middle > 0) ? `${part(r)} = ` : ''}${say(clockwise)}` },
      { label: 'So it', value: level ? 'balances' : `turns ${off > 0 ? 'clockwise' : 'anticlockwise'}` },
    ],
    columns: [
      { id: 'left', label: 'Left weight', unit: 'N', plain: true, colour: BLUE },
      { id: 'leftAt', label: 'Left distance', unit: 'cm', plain: true, colour: BLUE },
      { id: 'right', label: 'Right weight', unit: 'N', plain: true, colour: AMBER },
      { id: 'rightAt', label: 'Right distance', unit: 'cm', plain: true, colour: AMBER },
    ],
    now: { left: l.force, leftAt: -l.at, right: r.force, rightAt: r.at },
  };
}

function pictureOfLever(cfg: ForcesConfig, t: number): Picture {
  const kind = pick(cfg, 'kind') as LeverKind;
  const load = Math.max(0.1, num(cfg, 'load'));
  const loadAt = Math.max(1, num(cfg, 'loadAt'));
  const effortAt = Math.max(1, num(cfg, 'effortAt'));
  const effort = effortFor(load, loadAt, effortAt);
  const times = load / effort;
  return {
    ...NOTHING,
    layers: lever(kind, load, loadAt, effort, effortAt, t),
    readings: [
      { label: 'Moment of the load', value: `${threeFigures(load)} N × ${threeFigures(loadAt / 100)} m = ${threeFigures((load * loadAt) / 100)} N m` },
      { label: 'Effort needed', value: `${threeFigures((load * loadAt) / 100)} N m ÷ ${threeFigures(effortAt / 100)} m = ${threeFigures(effort)} N` },
      { label: 'Force is made', value: times >= 1 ? `${threeFigures(times)} times bigger` : `${threeFigures(1 / times)} times smaller` },
      { label: 'The effort moves', value: times >= 1 ? `${threeFigures(times)} times as far` : `${threeFigures(1 / times)} times less far` },
    ],
  };
}

function trainOf(cfg: ForcesConfig): number[] {
  const whole = (key: string, least: number) => Math.max(least, Math.min(80, Math.round(num(cfg, key))));
  const between = Math.round(num(cfg, 'between'));
  return [whole('first', 6), ...(between >= 6 ? [between] : []), whole('second', 6)];
}

function pictureOfGears(cfg: ForcesConfig, t: number): Picture {
  const teeth = trainOf(cfg);
  const out = gears({ teeth, speed: num(cfg, 'speed'), moment: num(cfg, 'moment') });
  const last = out[out.length - 1];
  const ratio = teeth[teeth.length - 1] / teeth[0];
  return {
    ...NOTHING,
    layers: gearing(teeth, out.map((g) => g.speed), out.map((g) => g.moment), t),
    readings: [
      { label: 'Ratio of the teeth', value: `${teeth[teeth.length - 1]} : ${teeth[0]}, or ${threeFigures(ratio)}` },
      { label: 'Driven gear turns', value: `${threeFigures(Math.abs(last.speed))} a second, ${last.speed * out[0].speed >= 0 ? 'the same way' : 'the other way'}` },
      { label: 'Moment on it', value: `${threeFigures(last.moment)} N m` },
      { label: 'So it is', value: Math.abs(ratio - 1) < 1e-9 ? 'just the same' : ratio > 1 ? 'slower and stronger' : 'faster and weaker' },
    ],
  };
}

// ------------------------------------------------------------------ liquids

function pictureOfTank(cfg: ForcesConfig, t: number): Picture {
  const liquid = LIQUID_BY_ID.get(pick(cfg, 'liquid') as LiquidId)!;
  const depth = Math.max(0, Math.min(2, num(cfg, 'depth')));
  const field = Math.max(0.1, num(cfg, 'gravity'));
  const air = num(cfg, 'air') >= 0.5 ? ATMOSPHERE : 0;
  const own = pressureAt(depth, liquid.density) * (field / FIELD);
  const say = (p: number) => (p >= 1000 ? `${threeFigures(p / 1000)} kPa` : `${threeFigures(p)} Pa`);
  return {
    ...NOTHING,
    layers: tank(depth, liquid.density, liquid.colour, field, num(cfg, 'holes') >= 0.5, t, say(own + air)),
    readings: [
      { label: 'Depth', value: `${threeFigures(depth)} m` },
      { label: 'Density', value: `${liquid.density.toLocaleString('en-GB').replace(/,/g, ' ')} kg/m³` },
      { label: 'Pressure, hρg', value: say(own) },
      ...(air ? [{ label: 'With the air', value: say(own + air) }] : []),
    ],
    columns: [
      { id: 'depth', label: 'Depth', unit: 'm', plain: true, colour: BLUE },
      { id: 'density', label: 'Density', unit: 'kg/m³', plain: true, colour: GREEN },
      { id: 'pressure', label: 'Pressure', unit: 'Pa', plain: true, colour: AMBER },
    ],
    now: { depth, density: liquid.density, pressure: Math.round(own + air) },
  };
}

function blockOf(cfg: ForcesConfig): { block: Block; solid: number; hollow: number } {
  const solid = SOLID_BY_ID.get(pick(cfg, 'solid') as SolidId)!;
  const hollow = Math.max(0, Math.min(0.98, num(cfg, 'hollow') / 100));
  return {
    block: { side: Math.max(0.01, num(cfg, 'side') / 100), density: solid.density * (1 - hollow), liquid: LIQUID_BY_ID.get(pick(cfg, 'liquid') as LiquidId)!.density, deep: 1 },
    solid: solid.density,
    hollow,
  };
}

const startOf = (cfg: ForcesConfig, b: Block): number => Math.max(0, Math.min(b.deep, num(cfg, 'from') / 100));

function pictureOfFloat(cfg: ForcesConfig, path: Float64Array, t: number): Picture {
  const { block, hollow } = blockOf(cfg);
  const at = Math.min(path.length - 1, Math.round(t * 100));
  const bottom = path[at];
  const solid = SOLID_BY_ID.get(pick(cfg, 'solid') as SolidId)!;
  const liquid = LIQUID_BY_ID.get(pick(cfg, 'liquid') as LiquidId)!;
  const [w, u] = [weightOf(block), upthrustAt(block, bottom)];
  const rests = restsAt(block);
  const settled = atRest(block, path, at);
  const area = block.side ** 2;
  return {
    ...NOTHING,
    layers: floating(block, bottom, solid.colour, liquid.colour, hollow),
    readings: [
      { label: 'Average density', value: `${threeFigures(block.density)} kg/m³` },
      { label: 'Push on the top', value: `${threeFigures(pressureAt(bottom - block.side, block.liquid) * area)} N` },
      { label: 'Push underneath', value: `${threeFigures(pressureAt(bottom, block.liquid) * area)} N` },
      { label: 'Upthrust', value: `${threeFigures(u)} N` },
      { label: 'Weight', value: `${threeFigures(w)} N` },
      {
        label: 'So it',
        value: settled ? (block.density < block.liquid ? `floats, ${Math.round((100 * rests) / block.side)}% under` : 'sits on the bottom') : block.density < block.liquid && bottom < 1.3 * block.side && at > 0 ? 'floats, bobbing' : Math.abs(u - w) < 0.01 * w ? 'is balanced' : u > w ? 'is pushed up' : 'sinks',
      },
    ],
  };
}

// ------------------------------------------------------------------ orbits

/** How long, in the unit anyone would use. */
function howLong(seconds: number): string {
  if (seconds < 5400) return `${threeFigures(seconds / 60)} minutes`;
  if (seconds < 172_800) return `${threeFigures(seconds / 3600)} hours`;
  if (seconds < 1.2e8) return `${threeFigures(seconds / 86_400)} days`;
  return `${threeFigures(seconds / 31_557_600)} years`;
}

function orbitOf(cfg: ForcesConfig): { centre: Centre; distance: number; speed: number } {
  const centre = CENTRE_BY_ID.get(pick(cfg, 'round') as Centre['id'])!;
  const distance = centre.id === 'earth' ? Math.max(6.4, num(cfg, 'earthAt')) * 1000 : Math.max(0.01, num(cfg, 'sunAt')) * AU;
  return { centre, distance, speed: Math.max(0, Math.min(3, num(cfg, 'speed') / 100)) };
}

function pictureOfOrbit(cfg: ForcesConfig, path: ReturnType<typeof followOrbit>, t: number): Picture {
  const { centre, distance, speed } = orbitOf(cfg);
  const at = Math.min(path.x.length - 1, Math.round(t / LAP / path.dt));
  const v = circular(centre, distance);
  const known = centre.known.find((k) => Math.abs(k.at / distance - 1) < 0.02);
  const say = (km: number) => (centre.id === 'sun' ? `${threeFigures(km / AU)} AU` : `${threeFigures(km / 1000)} thousand km`);
  const gone = path.vx[at] === 0 && path.vy[at] === 0;
  const circle = Math.abs(speed - 1) < 0.004;
  // Off the circle it is no longer the one that lives at this height, only something let go there.
  const name = known && (circle || !/^an? /.test(known.name)) ? known.name.replace(/^(the|a|an) /, '') : centre.id === 'sun' ? 'planet' : 'satellite';
  return {
    ...NOTHING,
    layers: orbiting(centre, path, t / LAP, centre.radius / distance, name),
    readings: [
      { label: 'Distance now', value: say(Math.hypot(path.x[at], path.y[at]) * distance) },
      { label: 'Speed now', value: gone ? '0: it has hit' : `${threeFigures(Math.hypot(path.vx[at], path.vy[at]) * v)} km/s` },
      { label: 'A circle needs', value: `${threeFigures(v)} km/s ${circle ? 'here' : 'at the start'}` },
      { label: 'One lap', value: circle ? howLong(period(centre, distance)) : speed >= Math.SQRT2 ? 'never comes back' : path.end === 'crash' ? 'does not finish one' : howLong(period(centre, distance / (2 - speed * speed))) },
      ...(known ? [{ label: circle ? 'This is where' : 'It started where', value: `${known.name} is` }] : []),
      { label: 'The path is', value: circle ? 'a circle' : path.end === 'crash' ? 'a fall' : speed >= Math.SQRT2 ? 'an escape' : 'an ellipse' },
    ],
    columns: [
      { id: 'distance', label: 'Distance', unit: centre.id === 'sun' ? 'AU' : 'thousand km', plain: true, colour: BLUE },
      { id: 'speed', label: 'Speed for a circle', unit: 'km/s', plain: true, colour: GREEN },
      { id: 'lap', label: 'Time for a lap', unit: centre.id === 'sun' ? 'years' : 'hours', plain: true, colour: AMBER },
    ],
    now: {
      distance: centre.id === 'sun' ? distance / AU : distance / 1000,
      speed: Math.round(100 * v) / 100,
      lap: Number((period(centre, distance) / (centre.id === 'sun' ? 31_557_600 : 3600)).toPrecision(4)),
    },
  };
}

// ------------------------------------------------------------------ surface

export function ForcesSurface({ tab }: { tab: TabState }) {
  const cfg = tab.forces;
  const { t, tMax } = tab.timeline;
  const setForces = useStore((s) => s.setForces);
  const setViewport = useStore((s) => s.setViewport);
  const fitViewport = useStore((s) => s.fitViewport);
  const plotRef = usePlot2DRef();
  useEffect(() => {
    fitViewport(FRAMES[cfg.view]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cfg.view, tab.id]);
  useSquareScales(plotRef, tab.viewport, true, 'contain');

  const settings = JSON.stringify([cfg.view, cfg.values, cfg.choices, tMax]);
  /* eslint-disable react-hooks/exhaustive-deps */
  const path = useMemo(() => {
    if (cfg.view === 'beam') return swing(beamOf(cfg), Math.min(600, tMax));
    if (cfg.view !== 'float') return null;
    const { block } = blockOf(cfg);
    return release(block, startOf(cfg, block), Math.min(600, tMax));
  }, [settings]);
  const course = useMemo(() => {
    if (cfg.view !== 'orbit') return null;
    const { centre, distance, speed } = orbitOf(cfg);
    return followOrbit(speed, Math.min(60, tMax / LAP), centre.radius / distance);
  }, [settings]);
  /* eslint-enable react-hooks/exhaustive-deps */

  let picture: Picture;
  if (course) picture = pictureOfOrbit(cfg, course, t);
  else if (path) picture = cfg.view === 'beam' ? pictureOfBeam(cfg, path, t) : pictureOfFloat(cfg, path, t);
  else if (cfg.view === 'lever') picture = pictureOfLever(cfg, t);
  else if (cfg.view === 'gears') picture = pictureOfGears(cfg, t);
  else picture = pictureOfTank(cfg, t);

  const scene: PlotScene = { viewport: tab.viewport, layers: picture.layers, showGrid: false, showMinorGrid: false, showAxes: false, ticksX: [], ticksY: [] };
  const instruments = useViewedInstruments({ cfg, views: FORCE_VIEWS, picture, onChange: setForces, explain: () => explain(cfg), hidden: hiddenIn(cfg) });
  return (
    <SandboxLayout
      storageKey="forces"
      canvas={<Plot2D ref={plotRef} scene={scene} onViewportChange={setViewport} showCrosshair={false} readout={() => null} />}
      instruments={instruments}
    />
  );
}

export function ForcesPanel({ tab }: { tab: TabState }) {
  const setForces = useStore((s) => s.setForces);
  return <ViewedPanel tab={tab} cfg={tab.forces} views={FORCE_VIEWS} onChange={setForces} clocks={FORCE_CLOCKS} frames={FRAMES} hidden={hiddenIn(tab.forces)} />;
}

function explain(cfg: ForcesConfig): AnalyticResult {
  const card = (title: string, equations: string[], caveat: string): AnalyticResult => ({ title, equations, caveat, quantities: [], overlay: null });
  switch (cfg.view) {
    case 'beam':
      return card('The principle of moments', [String.raw`M = F\,d`, String.raw`\text{clockwise} = \text{anticlockwise when balanced}`], 'Distances are straight across from the pivot to the line of the force. The rule tips until an end would touch the bench, and there is a little friction at the pivot, so half a per cent out still balances, as it does in a laboratory.');
    case 'lever':
      return card('A lever', [String.raw`F_1 d_1 = F_2 d_2`], 'The effort shown is just enough to hold the load. The lever itself is taken to weigh nothing, and to be tipped so little that the distances do not change. No lever gives anything away: what is gained in force is paid for in distance.');
    case 'gears':
      return card('Two gears', [String.raw`\frac{M_2}{M_1} = \frac{\text{teeth}_2}{\text{teeth}_1}`, String.raw`\frac{\text{speed}_2}{\text{speed}_1} = \frac{\text{teeth}_1}{\text{teeth}_2}`], 'No friction, so what is lost in speed is gained in moment exactly. A gear in between changes only which way the last one turns.');
    case 'tank':
      return card('Pressure and depth', [String.raw`p = h\,\rho\,g`, String.raw`v = \sqrt{2gh}\ \text{from a hole}`], 'The shape of the tank does not come into it. Jets fall one metre further than the bottom of the tank, and lose nothing to friction in the hole, which a real one does. Arrows are to scale within one tank, not between one liquid and another.');
    case 'float':
      return card('Upthrust', [String.raw`\text{upthrust} = (p_{\text{bottom}} - p_{\text{top}})\,A`, String.raw`= \text{weight of the liquid pushed aside}`], 'The arrows show the liquid’s own pressure; the air presses on everything alike and is left out. The block stays level. How it bobs is roughly right; where it settles is exact.');
    default:
      return card('Held in a circle', [String.raw`\frac{GMm}{r^2} = \frac{mv^2}{r}`, String.raw`v = \sqrt{\frac{GM}{r}}`], 'The dashed line is the circle. Every lap takes ten seconds here, whatever it takes in life. The middle is drawn to scale, unless that would make it too small to see, and nothing else’s gravity is counted.');
  }
}

export function forcesCsv(tab: TabState): string | null {
  const cfg = tab.forces;
  const { tMax } = tab.timeline;
  switch (cfg.view) {
    case 'float': {
      const { block } = blockOf(cfg);
      const path = release(block, startOf(cfg, block), Math.min(600, tMax));
      return toCsv(['time (s)', 'depth of the base (m)', 'upthrust (N)', 'weight (N)'], Array.from({ length: Math.floor(path.length / 5) }, (_, i) => [i / 20, path[5 * i], upthrustAt(block, path[5 * i]), weightOf(block)]));
    }
    case 'tank': {
      const liquid = LIQUID_BY_ID.get(pick(cfg, 'liquid') as LiquidId)!;
      return toCsv(['depth (m)', 'pressure (Pa)'], Array.from({ length: 21 }, (_, i) => [i / 10, pressureAt(i / 10, liquid.density) * (num(cfg, 'gravity') / FIELD)]));
    }
    case 'orbit': {
      const { centre } = orbitOf(cfg);
      return toCsv(['body', 'distance (km)', 'speed (km/s)', 'time for a lap (days)'], centre.known.map((k) => [k.name, k.at, circular(centre, k.at), period(centre, k.at) / 86_400]));
    }
    default:
      return null;
  }
}

