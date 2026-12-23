import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../core/store';
import { uid } from '../core/defaults';
import { SERIES_COLOURS, type Dial, type TabState } from '../core/types';
import {
  ELEMENT_SPECS,
  READING_INFO,
  SURROUNDINGS,
  SPEC_BY_KIND,
  advanceCircuit,
  availableReadings,
  buildNetlist,
  circuitSampleAt,
  createCircuitTrajectory,
  defaultValues,
  dialOf,
  filamentOf,
  flowPoint,
  hadBlown,
  lampVoltage,
  operatingPoint,
  readCircuit,
  readingLabel,
  readingValue,
  sourceVoltage,
  staticResistance,
  terminals,
  wireFlow,
  type CircuitElement,
  type CircuitTrajectory,
  type CircuitWorld,
  type ElementKind,
  type Netlist,
  type Reading,
  type ReadingKind,
} from '../core/physics/circuit';
import { axisUnit, engineering, threeFigures, written } from './circuitUnits';
import { analyseCircuit } from '../core/physics/analytic';
import { Plot2D } from '../components/plot/Plot2D';
import { usePlot2DRef } from '../components/shell/PlotContext';
import { useSettingsShown } from '../components/shell/SettingsContext';
import { SandboxLayout } from '../components/sandbox/SandboxLayout';
import { ProbePlot, groupByUnit, type Trace } from '../components/sandbox/ProbePlot';
import { AnalyticCard } from '../components/sandbox/AnalyticCard';
import { DialField } from '../components/sandbox/DialField';
import { Dials, type DialView } from '../components/sandbox/Dials';
import { TakenReadings } from '../components/sandbox/TakenReadings';
import { useSquareScales } from '../components/sandbox/useSquareScales';
import { ViewPanel } from '../components/panels/ViewPanel';
import {
  Button,
  Callout,
  Collapsible,
  Field,
  IconButton,
  NumberField,
  Row,
  SegmentedControl,
  Select,
  Slider,
  Stat,
  StatList,
  TextField,
  Toggle,
} from '../components/ui/controls';
import { IconClose, IconEye, IconEyeOff, IconPlus, IconRefresh, IconTrash } from '../components/ui/Icons';
import type { Layer, PlotScene } from '../plot/scene';
import { divergingColour, withAlpha } from '../plot/scene';
import { toCsv } from '../core/serialize';

/* The electronics sandbox.
 *
 * Components live on the edges of a square grid: one component per edge, its
 * two terminals on the two grid points. That single decision does most of the
 * work here. Connectivity becomes a union–find over grid points rather than
 * geometric hit-testing of wire ends; placement can never produce a
 * half-connected part; and the schematic looks like a schematic without any
 * routing code, because the grid *is* the routing.
 *
 * The price is that you cannot draw a diagonal, which no one wants to do
 * anyway, and that two wires crossing at a grid point are connected — the same
 * convention as a hand-drawn circuit with a dot, and the reason the
 * junction-dot notation exists at all.
 */

const PALETTE: ElementKind[] = [
  'wire',
  'cell',
  'battery',
  'supply',
  'ac',
  'resistor',
  'variable',
  'testwire',
  'bulb',
  'switch',
  'capacitor',
  'inductor',
  'diode',
  'led',
  'fuse',
  'thermistor',
  'ldr',
  'ammeter',
  'voltmeter',
  'ground',
];

/** Units that are never written with a k or an m in front. */
const PLAIN_UNITS = new Set(['cm', 'mm', '%', '°', '°C', 'lx', 'K', '', '10⁻⁸ Ω m']);

const WIRE_COLOUR = '#8ea0bd';
const LIT = '#fde68a';
const BROKEN = '#fb7185';

// ------------------------------------------------------------------ the run

interface Run {
  netlist: Netlist;
  traj: CircuitTrajectory | null;
  dc: ReturnType<typeof operatingPoint> | null;
}

function useCircuitRun(world: CircuitWorld, analysis: 'dc' | 'transient', until: number) {
  const signature = useMemo(() => `${analysis}:${JSON.stringify(world)}`, [world, analysis]);
  const ref = useRef<{ signature: string; run: Run } | null>(null);
  const [, bump] = useState(0);

  if (!ref.current || ref.current.signature !== signature) {
    const netlist = buildNetlist(world);
    ref.current = {
      signature,
      run:
        analysis === 'transient'
          ? { netlist, traj: createCircuitTrajectory(world, Math.max(0.001, until)), dc: null }
          : { netlist, traj: null, dc: operatingPoint(world, netlist) },
    };
  }
  const run = ref.current.run;

  const ready = run.traj ? advanceCircuit(run.traj, until, 30000) : true;
  useEffect(() => {
    if (ready) return;
    const id = requestAnimationFrame(() => bump((n) => n + 1));
    return () => cancelAnimationFrame(id);
  }, [ready, until, signature]);

  return { run, ready };
}

// ------------------------------------------------------------------ symbols

interface Geometry {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  ux: number;
  uy: number;
  nx: number;
  ny: number;
  mx: number;
  my: number;
}

function geometry(e: CircuitElement): Geometry {
  const ax = e.x;
  const ay = e.y;
  const bx = e.orientation === 'h' ? e.x + 1 : e.x;
  const by = e.orientation === 'v' ? e.y + 1 : e.y;
  const ux = bx - ax;
  const uy = by - ay;
  return { ax, ay, bx, by, ux, uy, nx: -uy, ny: ux, mx: (ax + bx) / 2, my: (ay + by) / 2 };
}

const HOLLOW = 'rgba(17,20,27,0.9)';
const WIRE_METAL = '#e0a366';
type At = (along: number, across: number) => [number, number];

const arrow = (from: [number, number], to: [number, number], colour: string): Layer => {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  return {
    type: 'arrows',
    arrows: [{ x: from[0] + dx / 2, y: from[1] + dy / 2, dx, dy, speed: 1 }],
    colour,
    width: 1.4,
    headSize: 6,
  };
};

/** The circle that lamps, meters and semiconductors are drawn in. */
const ring = (at: At): number[][] =>
  Array.from({ length: 41 }, (_, i) => at(0.5 + 0.2 * Math.cos((i / 20) * Math.PI), 0.2 * Math.sin((i / 20) * Math.PI)));

/** The box of a resistor. */
const box = (at: At, colour: string, half = 0.2, tall = 0.13): Layer[] => [
  poly(
    [at(0.5 - half, -tall), at(0.5 + half, -tall), at(0.5 + half, tall), at(0.5 - half, tall), at(0.5 - half, -tall)],
    colour,
    1.7,
    HOLLOW,
  ),
];

const poly = (points: number[][], colour: string, width = 1.6, fill?: string): Layer => ({
  type: 'polyline',
  xs: Float64Array.from(points.map((p) => p[0])),
  ys: Float64Array.from(points.map((p) => p[1])),
  colour,
  width,
  ...(fill ? { fill } : {}),
});

/**
 * Draws one component's symbol.
 *
 * These are the conventional shapes rather than anything invented: a student
 * who has drawn a circuit on paper should recognise every one of them without
 * a legend, and should be able to copy what they see here back onto paper. They
 * are the set printed in the AQA physics specifications.
 */
function symbol(e: CircuitElement, colour: string, brightness: number, blown = false): Layer[] {
  const g = geometry(e);
  const at = (along: number, across: number): [number, number] => [
    g.ax + g.ux * along + g.nx * across,
    g.ay + g.uy * along + g.ny * across,
  ];
  const layers: Layer[] = [];
  const lead = (from: number, to: number) => poly([at(from, 0), at(to, 0)], colour, 1.6);

  switch (e.kind) {
    case 'wire':
      return [poly([at(0, 0), at(1, 0)], colour, 1.8)];

    case 'ground': {
      // Always drawn hanging below its terminal, whichever edge it was
      // dropped on. An earth symbol pointing sideways into the circuit it
      // terminates reads as a mistake, and the netlist only uses terminal a
      // anyway, so the drawing is free to ignore the orientation.
      const down = (d: number, w: number): [number, number][] => [
        [g.ax - w, g.ay - d],
        [g.ax + w, g.ay - d],
      ];
      return [
        poly([[g.ax, g.ay], [g.ax, g.ay - 0.26]], colour, 1.6),
        poly(down(0.26, 0.2), colour, 2),
        poly(down(0.36, 0.13), colour, 2),
        poly(down(0.46, 0.06), colour, 2),
      ];
    }

    case 'resistor':
    case 'variable':
    case 'fuse':
    case 'thermistor':
    case 'ldr':
    case 'bulb':
    case 'led':
    case 'diode':
    case 'capacitor':
    case 'inductor':
    case 'switch':
    case 'cell':
    case 'battery':
    case 'supply':
    case 'ac':
    case 'ammeter':
    case 'voltmeter':
      layers.push(lead(0, 0.3), lead(0.7, 1));
      break;
    default:
      break;
  }

  switch (e.kind) {
    case 'resistor':
    case 'fuse':
      layers.push(...box(at, colour));
      if (e.kind === 'fuse') {
        if (!blown) layers.push(poly([at(0.3, 0), at(0.7, 0)], colour, 1.2));
        else layers.push(poly([at(0.3, 0), at(0.43, 0.03)], BROKEN, 1.4), poly([at(0.57, -0.03), at(0.7, 0)], BROKEN, 1.4));
      }
      break;

    case 'thermistor':
      layers.push(
        ...box(at, colour),
        // The bent stroke through the box: this one changes by itself.
        poly([at(0.26, -0.22), at(0.36, -0.22), at(0.68, 0.24)], colour, 1.4),
      );
      break;

    case 'variable':
      // An arrow through it instead: this one is changed by hand.
      layers.push(...box(at, colour), arrow(at(0.32, -0.26), at(0.7, 0.3), colour));
      break;

    case 'ldr':
      layers.push(
        poly(ring(at), colour, 1.7, HOLLOW),
        ...box(at, colour, 0.12, 0.055),
        poly([at(0.3, 0), at(0.38, 0)], colour, 1.5),
        poly([at(0.62, 0), at(0.7, 0)], colour, 1.5),
        arrow(at(0.12, 0.42), at(0.3, 0.22), colour),
        arrow(at(0.25, 0.46), at(0.43, 0.26), colour),
      );
      break;

    case 'testwire': {
      /* Laid along a ruler with a clip at each end, which is what it looks like
       * on the bench. The right-hand clip is the one that is moved. */
      const from = 0.12;
      const full = 0.76;
      const ruler = e.values.length <= 100 ? 100 : 200;
      const to = from + full * Math.min(1, e.values.length / ruler);
      const thick = Math.min(4, Math.max(1.4, 1 + 3 * e.values.diameter));
      const marks: number[] = [];
      for (let i = 0; i <= 10; i++) marks.push(...at(from + (full * i) / 10, -0.07), ...at(from + (full * i) / 10, i % 5 ? -0.12 : -0.16));
      const clip = (s: number) =>
        poly([at(s, 0), at(s - 0.03, 0.1), at(s + 0.03, 0.1), at(s, 0)], colour, 1.2, colour);
      return [
        { type: 'segments', data: Float64Array.from(marks), colour: withAlpha(colour, 0.45), width: 1 },
        poly([at(from, 0), at(from + full, 0)], withAlpha(WIRE_METAL, 0.35), thick),
        poly([at(from, 0), at(to, 0)], WIRE_METAL, thick),
        poly([at(0, 0), at(0.03, 0.1), at(from, 0.1)], colour, 1.6),
        poly([at(to, 0.1), at(0.97, 0.1), at(1, 0)], colour, 1.6),
        clip(from),
        clip(to),
      ];
    }

    case 'bulb': {
      const cross = blown ? BROKEN : colour;
      if (brightness > 0.02) {
        // A little of the light falls outside the glass.
        layers.push({ type: 'points', ...single(at(0.5, 0)), colour: withAlpha(LIT, 0.14 * brightness), radius: 34 });
      }
      layers.push(
        poly(ring(at), colour, 1.7, brightness > 0.02 ? withAlpha(LIT, 0.2 + 0.65 * brightness) : HOLLOW),
        poly([at(0.36, -0.14), at(0.64, 0.14)], cross, 1.3),
        poly([at(0.36, 0.14), at(0.64, -0.14)], cross, 1.3),
      );
      break;
    }

    case 'capacitor':
      layers.push(
        poly([at(0.44, -0.22), at(0.44, 0.22)], colour, 2.2),
        poly([at(0.56, -0.22), at(0.56, 0.22)], colour, 2.2),
      );
      // The leads stop at the plates rather than running through them.
      layers[0] = poly([at(0, 0), at(0.44, 0)], colour, 1.6);
      layers[1] = poly([at(0.56, 0), at(1, 0)], colour, 1.6);
      break;

    case 'inductor': {
      const bumps: number[][] = [];
      for (let i = 0; i <= 60; i++) {
        const s = 0.3 + (0.4 * i) / 60;
        const phase = ((s - 0.3) / 0.4) * Math.PI * 4;
        bumps.push(at(s, -0.11 * Math.abs(Math.sin(phase))));
      }
      layers.push(poly(bumps, colour, 1.7));
      break;
    }

    case 'diode':
    case 'led': {
      const dir = e.reversed ? -1 : 1;
      const tip = 0.5 + dir * 0.1;
      const back = 0.5 - dir * 0.1;
      const lit = e.kind === 'led' && brightness > 0.02;
      const glow = lit ? withAlpha(LIT, 0.35 + 0.6 * brightness) : colour;
      layers.push(
        poly(ring(at), colour, 1.7, lit ? withAlpha(LIT, 0.15 + 0.5 * brightness) : HOLLOW),
        poly([at(0.3, 0), at(0.7, 0)], colour, 1.4),
        poly([at(back, -0.11), at(back, 0.11), at(tip, 0), at(back, -0.11)], colour, 1.5, withAlpha(colour, 0.35)),
        poly([at(tip, -0.12), at(tip, 0.12)], colour, 1.8),
      );
      if (e.kind === 'led') {
        layers.push(arrow(at(0.58, 0.2), at(0.74, 0.38), glow), arrow(at(0.68, 0.13), at(0.84, 0.31), glow));
      }
      break;
    }

    case 'switch': {
      const closed = e.values.closed >= 0.5;
      layers.push(
        poly([at(0.3, 0), closed ? at(0.7, 0.02) : at(0.66, 0.24)], closed ? colour : BROKEN, 2),
        { type: 'points', ...single(at(0.3, 0)), colour, radius: 3.2 },
        { type: 'points', ...single(at(0.7, 0)), colour, radius: 3.2 },
      );
      break;
    }

    case 'cell':
    case 'battery': {
      // Long line, short line; a battery is two of them with a dashed line for
      // however many more there are in between.
      const pairs = e.kind === 'battery' ? [0.28, 0.64] : [0.46];
      const between = 0.08;
      const start = pairs[0];
      const end = pairs[pairs.length - 1] + between;
      for (const base of pairs) {
        const longSide = e.reversed ? base + between : base;
        const shortSide = e.reversed ? base : base + between;
        layers.push(poly([at(longSide, -0.24), at(longSide, 0.24)], colour, 2));
        layers.push(poly([at(shortSide, -0.12), at(shortSide, 0.12)], colour, 2));
      }
      if (e.kind === 'battery') {
        layers.push({ ...poly([at(start + between, 0), at(pairs[1], 0)], colour, 1.4), style: 'dashed' } as Layer);
      }
      layers[0] = poly([at(0, 0), at(start, 0)], colour, 1.6);
      layers[1] = poly([at(end, 0), at(1, 0)], colour, 1.6);
      layers.push({
        type: 'text',
        ...pointOf(at(e.reversed ? 0.86 : 0.14, -0.3)),
        text: '+',
        colour: withAlpha(colour, 0.9),
        align: 'center',
        baseline: 'middle',
        size: 11,
      });
      break;
    }

    case 'supply':
      // Two terminals, with whatever is inside left to the imagination.
      for (const s of [0.36, 0.64]) {
        layers.push({ type: 'points', ...single(at(s, 0)), colour, radius: 4, shape: 'ring' });
        const plus = (s < 0.5) !== e.reversed;
        layers.push({
          type: 'text',
          ...pointOf(at(s, -0.24)),
          text: plus ? '+' : '−',
          colour: withAlpha(colour, 0.9),
          align: 'center',
          baseline: 'middle',
          size: 12,
        });
      }
      break;

    case 'ac':
    case 'ammeter':
    case 'voltmeter': {
      layers.push(poly(ring(at), colour, 1.7, HOLLOW));
      if (e.kind === 'ac') {
        const wave: number[][] = [];
        for (let i = 0; i <= 30; i++) {
          const s = 0.36 + (0.28 * i) / 30;
          wave.push(at(s, 0.1 * Math.sin(((i / 30) * Math.PI * 2) - Math.PI)));
        }
        layers.push(poly(wave, colour, 1.5));
      } else {
        layers.push({
          type: 'text',
          ...pointOf(at(0.5, 0)),
          text: e.kind === 'ammeter' ? 'A' : 'V',
          colour,
          align: 'center',
          baseline: 'middle',
          size: 11,
          bold: true,
        });
      }
      break;
    }

    default:
      break;
  }

  return layers;
}

const pointOf = (p: [number, number]) => ({ x: p[0], y: p[1] });
const single = (p: [number, number]) => ({ xs: Float64Array.from([p[0]]), ys: Float64Array.from([p[1]]) });

/** What is written beside a part: its value, or for a meter what it reads. */
function valueText(e: CircuitElement, world: CircuitWorld, volts: number, amps: number): string {
  switch (e.kind) {
    case 'resistor':
      return engineering(e.values.resistance, 'Ω');
    case 'bulb':
      // A lamp has its voltage and power printed on it, because its resistance
      // is not any one number.
      return e.values.filament >= 0.5
        ? `${engineering(lampVoltage(e), 'V')}, ${engineering(e.values.rating, 'W')}`
        : engineering(e.values.resistance, 'Ω');
    case 'variable':
    case 'thermistor':
    case 'ldr':
      return written(staticResistance(e, world, false), READING_INFO.resistance);
    case 'testwire':
      return `${threeFigures(e.values.length)} cm`;
    case 'supply':
      // One that is turning its own dial says where the dial has got to.
      return written(e.values.sweep > 0 && Number.isFinite(volts) ? volts : e.values.voltage, READING_INFO.voltage);
    case 'ammeter':
      return written(amps, READING_INFO.current);
    case 'voltmeter':
      return written(volts, READING_INFO.voltage);
    case 'cell':
      return engineering(e.values.emf, 'V');
    case 'battery':
      return engineering(e.values.emf * Math.max(1, Math.round(e.values.cells)), 'V');
    case 'ac':
      return `${engineering(e.values.amplitude, 'V')} @ ${engineering(e.values.frequency, 'Hz')}`;
    case 'capacitor':
      return engineering(e.values.capacitance, 'F');
    case 'inductor':
      return engineering(e.values.inductance, 'H');
    case 'fuse':
      return engineering(e.values.rating, 'A');
    case 'led':
    case 'diode':
      return `${e.values.forward.toFixed(1)} V`;
    default:
      return '';
  }
}

// ------------------------------------------------------------------ scene

interface Instant {
  voltage: (index: number) => number;
  current: (index: number) => number;
  /** ∫I dt through the element since t = 0, which is what the dots follow. */
  charge: (index: number) => number;
  energy: (index: number) => number;
  /** Filament temperature. */
  kelvin: (index: number) => number;
  blown: (index: number) => boolean;
  nodeVoltage: (node: number) => number;
  /** Largest |I| over the whole run, for scaling the animation. */
  peakCurrent: number;
  time: number;
}

/** What one reading of one part says at this instant. */
function valueNow(world: CircuitWorld, instant: Instant, e: CircuitElement, i: number, kind: ReadingKind): number {
  return readingValue(e, instant.voltage(i), instant.current(i), kind, world, {
    blown: instant.blown(i),
    kelvin: instant.kelvin(i),
    charge: instant.charge(i),
    energy: instant.energy(i),
  });
}

function buildCircuitScene(
  tab: TabState,
  run: Run,
  instant: Instant,
  hover: { x: number; y: number; orientation: 'h' | 'v' } | null,
): PlotScene {
  const cfg = tab.circuits;
  const world = cfg.world;
  const layers: Layer[] = [];
  const netlist = run.netlist;

  let biggest = 1e-9;
  netlist.active.forEach((_, i) => {
    biggest = Math.max(biggest, Math.abs(instant.current(i)));
  });
  let maxNodeVoltage = 1e-9;
  for (let n = 0; n < netlist.nodeCount; n++) {
    maxNodeVoltage = Math.max(maxNodeVoltage, Math.abs(instant.nodeVoltage(n)));
  }

  const indexOf = new Map(netlist.active.map((e, i) => [e.id, i]));

  for (const e of world.elements) {
    const index = indexOf.get(e.id);
    const selected = cfg.selectedId === e.id;
    let colour = e.kind === 'wire' ? WIRE_COLOUR : '#c7d2e4';

    if (cfg.showNodeVoltages && netlist.nodeCount > 0) {
      // Wires are coloured by the potential they sit at, which turns "where
      // does the voltage actually drop?" from an exercise into something you
      // can see at a glance.
      const [a] = terminals(e);
      const node = netlist.nodeOfPoint.get(`${a[0]},${a[1]}`);
      if (e.kind === 'wire' && node !== undefined) {
        const v = node < 0 ? 0 : instant.nodeVoltage(node);
        colour = divergingColour(0.5 + (0.5 * v) / (maxNodeVoltage * 1.05));
      }
    }
    if (selected) colour = '#8b7cf6';

    const brightness =
      index !== undefined && (e.kind === 'bulb' || e.kind === 'led') ? valueNow(world, instant, e, index, 'brightness') : 0;
    const blown = index !== undefined && instant.blown(index);

    layers.push(...symbol(e, colour, brightness, blown));

    if ((cfg.showValues || cfg.showNames) && e.kind !== 'wire' && e.kind !== 'ground') {
      const g = geometry(e);
      // Clear of the arrows, for the symbols that have them.
      const off = e.kind === 'led' || e.kind === 'ldr' ? 0.56 : e.kind === 'variable' || e.kind === 'thermistor' ? 0.42 : 0.36;
      const text = blown
        ? e.kind === 'fuse'
          ? 'blown'
          : 'burnt out'
        : valueText(e, world, index === undefined ? NaN : instant.voltage(index), index === undefined ? NaN : instant.current(index));
      layers.push({
        type: 'text',
        x: g.mx + g.nx * off,
        y: g.my + g.ny * off,
        text: [cfg.showNames ? e.label : '', cfg.showValues || blown ? text : ''].filter(Boolean).join(' '),
        colour: 'rgba(154,163,184,0.95)',
        // Beside an upright part it runs away from the symbol, not across it.
        align: e.orientation === 'h' ? 'center' : 'right',
        baseline: 'middle',
        size: 10,
      });
    }
  }

  // ---- current flow -----------------------------------------------------
  // Below a nanoamp it is the solver keeping a loose end from floating off.
  if (cfg.showCurrent && instant.peakCurrent > 1e-9) {
    /* Where the charge has got to, not how fast it is moving now.
     *
     * The dots used to be placed at t·I(t): the elapsed time times the present
     * current. For a circuit with a steady current that is the same thing as
     * ∫I dt and looks perfectly convincing, which is why it survived. For any
     * circuit that changes it is wrong, and visibly so — a discharging RC pair
     * has t·e^(−t/τ) turning over at t = τ, so the dots slow, stop and run
     * *backwards* while the current is still flowing the same way; an AC
     * supply gives t·sin(ωt), a sweep that grows without bound instead of an
     * oscillation. Integrating the current is both correct and, for the DC
     * case, identical to what was there before.
     *
     * The scale is the largest current anywhere over the whole run, so the
     * busiest branch moves at a readable speed and the quiet ones crawl in
     * proportion. Taking that maximum per-instant instead — as this also used
     * to — made every branch race at an AC zero crossing, where all the
     * currents are tiny and only their ratio survives. */
    const reference = Math.max(1e-12, instant.peakCurrent);
    // Electrons are negative, so they drift against the conventional current.
    const sense = cfg.flowMode === 'electron' ? -1 : 1;
    const xs: number[] = [];
    const ys: number[] = [];
    const trail = (e: CircuitElement, charge: number, current: number) => {
      if (!Number.isFinite(charge) || Math.abs(current) < reference * 0.002) return;
      const dots = 3;
      const travelled = (sense * charge * 0.6) / reference;
      for (let d = 0; d < dots; d++) {
        // flowPoint, not geometry: a reversed component is drawn along the
        // grid axis but carries its current the other way.
        const [px, py] = flowPoint(e, d / dots + travelled);
        xs.push(px);
        ys.push(py);
      }
    };

    const count = netlist.active.length;
    const currents = new Float64Array(count);
    const charges = new Float64Array(count);
    for (let i = 0; i < count; i++) {
      currents[i] = instant.current(i);
      charges[i] = instant.charge(i);
      trail(netlist.active[i], charges[i], currents[i]);
    }
    /* The wires carry the flow too. Without them the dots stop at one
     * component and reappear at the next, and the one thing the animation is
     * for — seeing the current go *round* — is exactly what is missing. */
    const wireCharge = wireFlow(netlist, charges);
    const wireCurrent = wireFlow(netlist, currents);
    netlist.wires.forEach((w, j) => trail(w, wireCharge[j], wireCurrent[j]));

    if (xs.length) {
      layers.push({
        type: 'points',
        xs: Float64Array.from(xs),
        ys: Float64Array.from(ys),
        colour: cfg.flowMode === 'electron' ? '#60d5fa' : '#fbbf24',
        radius: 2.6,
        alpha: 0.9,
      });
    }
  }

  // ---- node voltages ----------------------------------------------------
  if (cfg.showNodeVoltages) {
    const seen = new Set<number>();
    for (const [pointKey, node] of netlist.nodeOfPoint) {
      if (seen.has(node)) continue;
      seen.add(node);
      const [x, y] = pointKey.split(',').map(Number);
      const v = node < 0 ? 0 : instant.nodeVoltage(node);
      layers.push({
        type: 'text',
        x,
        y: y - 0.22,
        text: `${v.toFixed(2)} V`,
        colour: node < 0 ? 'rgba(148,163,184,0.8)' : 'rgba(56,189,248,0.95)',
        align: 'center',
        baseline: 'bottom',
        size: 9,
      });
    }
  }

  // ---- placement preview ------------------------------------------------
  if (hover && cfg.tool !== 'select') {
    const ghost: CircuitElement = {
      id: 'ghost',
      kind: cfg.tool as ElementKind,
      x: hover.x,
      y: hover.y,
      orientation: hover.orientation,
      reversed: false,
      values: defaultValues(cfg.tool as ElementKind),
      label: '',
    };
    for (const l of symbol(ghost, 'rgba(139,124,246,0.55)', 0)) layers.push(l);
  }

  /* Grid lines on the integers, which is exactly where components can go.
   * The generic "nice ticks" chooser would pick 2s or 0.5s depending on the
   * zoom, and a placement grid whose lines are not the placement positions is
   * worse than no grid at all. */
  const ticks = (min: number, max: number) => {
    const out: number[] = [];
    const from = Math.ceil(min);
    const to = Math.floor(max);
    // Stop drawing once the lines would be closer together than they are
    // useful; the schematic is legible without them when zoomed far out.
    if (to - from > 120) return [];
    for (let v = from; v <= to; v++) out.push(v);
    return out;
  };

  return {
    viewport: tab.viewport,
    layers,
    showGrid: tab.showGrid,
    showMinorGrid: false,
    showAxes: false,
    ticksX: ticks(tab.viewport.xMin, tab.viewport.xMax),
    ticksY: ticks(tab.viewport.yMin, tab.viewport.yMax),
    formatX: () => '',
    formatY: () => '',
  };
}

// ------------------------------------------------------------------ surface

/** The grid edge nearest a point, and whether it runs across or down. */
function nearestEdge(x: number, y: number): { x: number; y: number; orientation: 'h' | 'v' } {
  const hx = Math.round(x - 0.5);
  const hy = Math.round(y);
  const vx = Math.round(x);
  const vy = Math.round(y - 0.5);
  const dh = Math.hypot(x - (hx + 0.5), y - hy);
  const dv = Math.hypot(x - vx, y - (vy + 0.5));
  return dh <= dv ? { x: hx, y: hy, orientation: 'h' } : { x: vx, y: vy, orientation: 'v' };
}

export function CircuitSurface({ tab }: { tab: TabState }) {
  const cfg = tab.circuits;
  const setCircuits = useStore((s) => s.setCircuits);
  const setViewport = useStore((s) => s.setViewport);
  const patchActive = useStore((s) => s.patchActive);
  const commit = useStore((s) => s.commit);
  const plotRef = usePlot2DRef();
  const settingsShown = useSettingsShown();
  const [hover, setHover] = useState<{ x: number; y: number; orientation: 'h' | 'v' } | null>(null);
  const paintingRef = useRef(false);

  const { run, ready } = useCircuitRun(cfg.world, cfg.analysis, tab.timeline.tMax);
  useSquareScales(plotRef, tab.viewport);
  const traj = run.traj;
  const sampleIndex = traj ? circuitSampleAt(traj, tab.timeline.t) : 0;

  const instant = useMemo((): Instant => {
    const count = run.netlist.active.length;
    const nodes = run.netlist.nodeCount;
    if (traj && traj.count > 0) {
      const k = Math.min(sampleIndex, traj.count - 1);
      return {
        voltage: (i) => traj.voltage[k * count + i],
        current: (i) => traj.current[k * count + i],
        charge: (i) => traj.charge[k * count + i],
        energy: (i) => traj.energy[k * count + i],
        kelvin: (i) => traj.filament[k * count + i],
        blown: (i) => hadBlown(traj, i, k),
        nodeVoltage: (n) => traj.nodeVoltage[k * nodes + n],
        peakCurrent: traj.peakCurrent,
        time: traj.time[k],
      };
    }
    const dc = run.dc;
    let peak = 0;
    for (let i = 0; i < count; i++) peak = Math.max(peak, Math.abs(dc?.elementCurrent[i] ?? 0));
    return {
      voltage: (i) => dc?.elementVoltage[i] ?? 0,
      current: (i) => dc?.elementCurrent[i] ?? 0,
      // Nothing is changing, so the charge delivered really is I·t.
      charge: (i) => (dc?.elementCurrent[i] ?? 0) * tab.timeline.t,
      energy: (i) => (dc?.elementCurrent[i] ?? 0) * (dc?.elementVoltage[i] ?? 0) * tab.timeline.t,
      kelvin: (i) => dc?.filament[i] ?? NaN,
      // The steady state is worked out as though nothing gives way. What would
      // is said underneath instead.
      blown: () => false,
      nodeVoltage: (n) => dc?.nodeVoltage[n] ?? 0,
      peakCurrent: peak,
      time: tab.timeline.t,
    };
  }, [run, traj, sampleIndex, tab.timeline.t]);

  const editWorld = useCallback(
    (elements: CircuitElement[], select?: string | null) => {
      commit();
      setCircuits({
        world: { ...cfg.world, elements },
        ...(select !== undefined ? { selectedId: select } : {}),
      });
      patchActive({ timeline: { ...tab.timeline, t: 0 } });
    },
    [commit, setCircuits, cfg.world, patchActive, tab.timeline],
  );

  /* Ground is the one part that occupies a *point* rather than an edge, so it
   * never blocks a wire and is only picked when nothing else is on the edge.
   * Treating it like everything else meant a ground symbol made both edges at
   * its corner unusable, which is exactly the corner a return rail wants. */
  const onEdge = useCallback(
    (elements: CircuitElement[], edge: { x: number; y: number; orientation: 'h' | 'v' }) =>
      elements.find((e) => e.kind !== 'ground' && e.x === edge.x && e.y === edge.y && e.orientation === edge.orientation),
    [],
  );

  const elementAt = useCallback(
    (edge: { x: number; y: number; orientation: 'h' | 'v' }) =>
      onEdge(cfg.world.elements, edge) ??
      cfg.world.elements.find((e) => e.kind === 'ground' && e.x === edge.x && e.y === edge.y),
    [cfg.world.elements, onEdge],
  );

  const place = useCallback(
    (edge: { x: number; y: number; orientation: 'h' | 'v' }, elements: CircuitElement[]): CircuitElement[] | null => {
      const kind = cfg.tool as ElementKind;
      const occupied =
        kind === 'ground'
          ? elements.find((e) => e.kind === 'ground' && e.x === edge.x && e.y === edge.y)
          : onEdge(elements, edge);
      // A second wire on an edge that already has one is a no-op rather than a
      // duplicate: painting a run of wire drags across the same edge
      // repeatedly, and every one of those would otherwise be a new element.
      if (occupied) return null;
      const spec = SPEC_BY_KIND.get(kind);
      const count = elements.filter((e) => e.kind === kind).length + 1;
      const label =
        kind === 'wire' || kind === 'ground'
          ? ''
          : `${spec?.name ?? kind}${count > 1 ? ` ${count}` : ''}`;
      const element: CircuitElement = {
        id: uid(kind),
        kind,
        x: edge.x,
        y: edge.y,
        orientation: edge.orientation,
        reversed: false,
        values: defaultValues(kind),
        label,
      };
      return [...elements, element];
    },
    [cfg.tool, onEdge],
  );

  const onPointerDown = useCallback(
    (e: { x: number; y: number; button: number }): boolean => {
      if (e.button !== 0) return false;
      const edge = nearestEdge(e.x, e.y);

      if (cfg.tool === 'select') {
        const hit = elementAt(edge);
        setCircuits({ selectedId: hit?.id ?? null });
        return !!hit;
      }

      const next = place(edge, cfg.world.elements);
      if (next) {
        editWorld(next, next[next.length - 1].id);
      }
      paintingRef.current = cfg.tool === 'wire';
      return true;
    },
    [cfg.tool, cfg.world.elements, elementAt, setCircuits, place, editWorld],
  );

  const onPointerMove = useCallback(
    (e: { x: number; y: number }) => {
      const edge = nearestEdge(e.x, e.y);
      setHover(edge);
      if (!paintingRef.current) return;
      const next = place(edge, cfg.world.elements);
      // Painting a wire run adds edges without a commit each: the whole stroke
      // is one undo step, taken when the pointer comes up.
      if (next) setCircuits({ world: { ...cfg.world, elements: next } });
    },
    [cfg.world, place, setCircuits],
  );

  const onPointerUp = useCallback(() => {
    if (paintingRef.current) {
      paintingRef.current = false;
      commit();
    }
  }, [commit]);

  const scene = useMemo(
    () => buildCircuitScene(tab, run, instant, hover),
    [tab, run, instant, hover],
  );

  const analytic = useMemo(() => analyseCircuit(cfg.world, run.netlist), [cfg.world, run.netlist]);

  const traces = useMemo((): (Trace & { turned: boolean })[] => {
    if (!traj || traj.count < 1) return [];
    const upTo = Math.min(sampleIndex, traj.count - 1);
    const stride = Math.max(1, Math.floor(upTo / 1200));
    const points = Math.floor(upTo / stride) + 1;
    return cfg.readings
      .filter((r) => r.visible)
      .map((r) => {
        const xs = new Float64Array(points);
        const ys = new Float64Array(points);
        for (let i = 0; i < points; i++) {
          const k = Math.min(upTo, i * stride);
          xs[i] = traj.time[k];
          ys[i] = readCircuit(traj, r, k);
        }
        const overlay =
          analytic.overlay && analytic.overlay.kind === r.kind && analytic.overlay.target === r.target
            ? analytic.overlay
            : null;
        let predicted: Float64Array | undefined;
        if (overlay) {
          predicted = new Float64Array(points);
          for (let i = 0; i < points; i++) predicted[i] = overlay.fn(xs[i]);
        }
        // The simulator reports voltages relative to how the part was laid
        // down, so a cell placed one way round gives a negative reading of a
        // perfectly ordinary charging curve. The prediction is always written
        // the positive way up, so match its sign rather than showing the user
        // an upside-down exponential and calling it a mismatch.
        const turned = !!predicted && ys.length > 0 && predicted[predicted.length - 1] * ys[ys.length - 1] < 0;
        if (turned) for (let i = 0; i < points; i++) ys[i] = -ys[i];
        return {
          turned,
          id: r.id,
          label: readingLabel(cfg.world, r),
          unit: READING_INFO[r.kind].unit,
          colour: r.colour,
          xs,
          ys,
          predicted,
          predictedLabel: overlay?.label,
        };
      });
  }, [traj, sampleIndex, cfg.readings, cfg.world, analytic]);

  /* The axes hold for the whole run, in whatever unit suits the largest value
   * in it. Traces in one unit share a chart, so they share its scale too. */
  const samples = traj?.count ?? 0;
  const ranges = useMemo(() => {
    const out = new Map<string, [number, number]>();
    if (!traj || traj.count < 1) return out;
    const stride = Math.max(1, Math.floor(traj.count / 1500));
    for (const r of cfg.readings) {
      let low = Infinity;
      let high = -Infinity;
      for (let k = 0; k < traj.count; k += stride) {
        const value = readCircuit(traj, r, k);
        if (!Number.isFinite(value)) continue;
        low = Math.min(low, value);
        high = Math.max(high, value);
      }
      if (low <= high) out.set(r.id, [low, high]);
    }
    return out;
  }, [traj, samples, cfg.readings]);
  const spanOf = (ids: string[]): [number, number] | undefined => {
    const each = ids.map((id) => ranges.get(id)).filter((r): r is [number, number] => r !== undefined);
    return each.length ? [Math.min(...each.map((r) => r[0])), Math.max(...each.map((r) => r[1]))] : undefined;
  };
  const unitFor = (ids: string[], kind: ReadingKind) => {
    const span = spanOf(ids) ?? [0, 0];
    return axisUnit(Math.max(Math.abs(span[0]), Math.abs(span[1])), READING_INFO[kind]);
  };

  const turned = new Set(traces.filter((t) => t.turned).map((t) => t.id));
  const groups = groupByUnit(traces).map((group) => {
    const ids = group.map((t) => t.id);
    const kind = cfg.readings.find((r) => r.id === ids[0])?.kind ?? 'voltage';
    const { unit, times } = unitFor(ids, kind);
    // A trace turned over to match its prediction takes its range with it.
    const ends = group.flatMap((t) => {
      const own = ranges.get(t.id);
      return own ? (turned.has(t.id) ? [-own[1], -own[0]] : own) : [];
    });
    const scale = (values: Float64Array) => (times === 1 ? values : values.map((v) => v * times));
    return {
      unit,
      range: ends.length ? ([Math.min(...ends) * times, Math.max(...ends) * times] as [number, number]) : undefined,
      traces: group.map((t) => ({ ...t, unit, ys: scale(t.ys), predicted: t.predicted && scale(t.predicted) })),
    };
  });

  /* One reading against another: for a lamp with the supply swept slowly up and
   * down, its current–voltage graph. */
  const against = (() => {
    if (cfg.plotMode !== 'phase' || !traj || traj.count < 1) return null;
    const x = cfg.readings.find((r) => r.id === cfg.phaseX);
    const y = cfg.readings.find((r) => r.id === cfg.phaseY);
    if (!x || !y) return null;
    const upTo = Math.min(sampleIndex, traj.count - 1);
    const stride = Math.max(1, Math.floor(upTo / 2000));
    const at: number[] = [];
    for (let k = 0; k < upTo; k += stride) at.push(k);
    at.push(upTo);
    const axis = (r: Reading) => {
      const { unit, times } = unitFor([r.id], r.kind);
      const span = spanOf([r.id]) ?? [0, 1];
      return {
        name: `${readingLabel(cfg.world, r)} (${unit})`,
        values: Float64Array.from(at, (k) => readCircuit(traj, r, k) * times),
        // Both axes through zero, or a graph of proportion does not look it.
        range: [Math.min(0, span[0] * times), Math.max(0, span[1] * times)] as [number, number],
      };
    };
    return { x: axis(x), y: axis(y), colour: y.colour };
  })();

  const problem = run.netlist.problems[0] ?? traj?.failure ?? null;
  const wouldBlow = run.dc
    ? run.netlist.active.filter((_, i) => run.dc?.blown[i]).map((e) => `${e.label || 'This part'} would ${e.kind === 'fuse' ? 'blow' : 'burn out'}`)
    : [];

  const dials = cfg.dials.flatMap((d): DialView[] => {
    const found = dialOf(cfg.world, d.id);
    if (!found) return [];
    const { spec, value, element } = found;
    const min = d.min ?? spec.min;
    const max = d.max ?? spec.max;
    const alone = !element || (SPEC_BY_KIND.get(element.kind)?.values.length ?? 0) === 1;
    const name = element?.label || (element && SPEC_BY_KIND.get(element.kind)?.name) || '';
    return [
      {
        id: d.id,
        label: !element ? spec.label : alone ? name : `${name}: ${spec.label.toLowerCase()}`,
        text: written(value, { unit: spec.unit, plain: PLAIN_UNITS.has(spec.unit) }),
        value,
        min,
        max,
        step: spec.step,
        log: (spec.log ?? false) && min > 0,
        toggle: spec.toggle !== undefined,
      },
    ];
  });

  /** Is there anything here that takes time to settle? */
  const settles = run.netlist.active.some((e) => e.kind === 'capacitor' || e.kind === 'inductor');

  const now = (r: Reading): number => {
    const i = run.netlist.active.findIndex((e) => e.id === r.target);
    return i < 0 ? NaN : valueNow(cfg.world, instant, run.netlist.active[i], i, r.kind);
  };

  // A lesson that measures nothing and has nothing to turn is a diagram, and
  // has no use for an empty panel telling the reader to add something to it.
  const diagram = !settingsShown && !cfg.readings.length && !dials.length && !cfg.showEquations && !cfg.selectedId;

  return (
    <SandboxLayout
      storageKey="circuits"
      canvas={
        <div className="flex h-full w-full flex-col">
          {settingsShown && (
            <CircuitToolbar
              tool={cfg.tool}
              onTool={(tool) => setCircuits({ tool })}
              analysis={cfg.analysis}
              onAnalysis={(analysis) => setCircuits({ analysis })}
            />
          )}
          <div className="relative min-h-0 flex-1">
            <Plot2D
              ref={plotRef}
              scene={scene}
              onViewportChange={setViewport}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              showCrosshair={false}
              readout={() => null}
            />
            {problem && (
              <div className="pointer-events-none absolute inset-x-3 bottom-3">
                <Callout kind="warn">{problem}</Callout>
              </div>
            )}
            {!problem && (run.netlist.warnings.length > 0 || wouldBlow.length > 0) && (
              <div className="pointer-events-none absolute inset-x-3 bottom-3">
                <Callout kind={wouldBlow.length ? 'warn' : 'info'}>
                  {wouldBlow.length
                    ? `${wouldBlow.join(', and ')} at this current. “Over time” shows it happen.`
                    : run.netlist.warnings[0]}
                </Callout>
              </div>
            )}
            {!ready && (
              <div className="pointer-events-none absolute right-3 top-3 rounded bg-surface-0/85 px-2 py-1 text-2xs text-ink-faint">
                solving…
              </div>
            )}
          </div>
        </div>
      }
      instruments={
        diagram ? null : (
        <>
          <Dials
            dials={dials}
            onChange={(id, value) => {
              const next = dialOf(cfg.world, id)?.set(value);
              if (!next) return;
              commit();
              setCircuits({ world: next });
              patchActive({ timeline: { ...tab.timeline, t: 0 } });
            }}
          />
          <div className="border-b border-edge px-3 py-2">
            <h3 className="text-xs font-semibold text-ink">
              {cfg.analysis === 'dc' && settles ? 'Steady state' : 'Readings'}
            </h3>
            {cfg.analysis === 'dc'
              ? settles && (
                  <p className="mt-0.5 text-2xs text-ink-faint">
                    Capacitors are open circuits and inductors are shorts, so this is where the circuit settles.
                  </p>
                )
              : traces.some((t) => t.predicted) && (
                  <p className="mt-0.5 text-2xs text-ink-faint">Dashed lines are the analytic prediction.</p>
                )}
          </div>

          {cfg.analysis === 'dc' ? (
            <>
            <div className="border-b border-edge px-3 py-2.5">
              <StatList>
                {cfg.readings.map((r) => (
                  <Stat key={r.id} label={readingLabel(cfg.world, r)} value={written(now(r), READING_INFO[r.kind])} />
                ))}
              </StatList>
              {cfg.readings.length === 0 && (
                <p className="text-2xs leading-relaxed text-ink-faint">
                  Add a reading from the panel on the left to see it here.
                </p>
              )}
            </div>
            {/* Only where there is something to change between one and the next. */}
            {cfg.readings.length > 1 && (settingsShown || dials.length > 0 || cfg.taken.length > 0) && (
              <TakenReadings
                columns={cfg.readings.map((r) => ({
                  id: r.id,
                  label: readingLabel(cfg.world, r),
                  unit: READING_INFO[r.kind].unit,
                  plain: READING_INFO[r.kind].plain,
                  colour: r.colour,
                }))}
                rows={cfg.taken}
                across={cfg.phaseX}
                up={cfg.phaseY}
                onAxes={(axes) =>
                  setCircuits({
                    ...(axes.across ? { phaseX: axes.across } : {}),
                    ...(axes.up ? { phaseY: axes.up } : {}),
                  })
                }
                onTake={() => {
                  commit();
                  const row = Object.fromEntries(cfg.readings.map((r) => [r.id, now(r)] as const).filter(([, v]) => Number.isFinite(v)));
                  setCircuits({ taken: [...cfg.taken, row] });
                }}
                onRemove={(index) => {
                  commit();
                  setCircuits({ taken: cfg.taken.filter((_, i) => i !== index) });
                }}
                onClear={() => {
                  commit();
                  setCircuits({ taken: [] });
                }}
              />
            )}
            </>
          ) : against ? (
            <ProbePlot
              traces={[{ id: 'against', label: '', unit: against.y.name, colour: against.colour, xs: against.x.values, ys: against.y.values }]}
              xLabel={against.x.name}
              cursorTime={null}
              height={300}
              xRange={against.x.range}
              yRange={against.y.range}
              dot
            />
          ) : (
            groups.map((group, i) => (
              <ProbePlot
                key={group.traces.map((t) => t.id).join('|') || i}
                traces={group.traces}
                xLabel="t (s)"
                xRange={[0, Math.max(1e-9, tab.timeline.tMax)]}
                yRange={group.range}
                cursorTime={traj && traj.count ? traj.time[Math.min(sampleIndex, traj.count - 1)] : null}
                height={Math.max(140, Math.round(330 / Math.max(1, groups.length)))}
              />
            ))
          )}
          {cfg.analysis === 'transient' && !against && groups.length === 0 && (
            <p className="px-3 py-6 text-center text-2xs text-ink-faint">
              {cfg.readings.length
                ? 'Press play, or drag the timeline, and the traces appear here.'
                : 'Add a reading from the panel on the left.'}
            </p>
          )}

          <ElementReadout tab={tab} run={run} instant={instant} />
          {cfg.showEquations && <AnalyticCard result={analytic} />}
        </>
        )
      }
    />
  );
}

function ElementReadout({ tab, run, instant }: { tab: TabState; run: Run; instant: Instant }) {
  const cfg = tab.circuits;
  const index = run.netlist.active.findIndex((e) => e.id === cfg.selectedId);
  if (index < 0) return null;
  const e = run.netlist.active[index];
  const v = instant.voltage(index);
  const i = instant.current(index);
  const power = v * i;
  const resistance = staticResistance(e, cfg.world, instant.blown(index), instant.kelvin(index));

  return (
    <div className="border-t border-edge px-3 py-2.5">
      <h3 className="mb-1.5 text-xs font-semibold text-ink">{e.label || SPEC_BY_KIND.get(e.kind)?.name}</h3>
      <StatList>
        <Stat label="Voltage across" value={written(v, READING_INFO.voltage)} />
        <Stat label="Current through" value={written(i, READING_INFO.current)} />
        <Stat
          label={power >= 0 ? 'Power dissipated' : 'Power delivered'}
          value={written(Math.abs(power), READING_INFO.power)}
          emphasis
        />
        {Number.isFinite(resistance) && resistance < 1e11 && (
          <Stat label="Resistance" value={written(resistance, READING_INFO.resistance)} />
        )}
        {e.kind === 'capacitor' && <Stat label="Charge" value={written(e.values.capacitance * v, READING_INFO.charge)} />}
        {e.kind === 'capacitor' && (
          <Stat label="Energy stored" value={written(0.5 * e.values.capacitance * v * v, READING_INFO.stored)} />
        )}
        {e.kind === 'inductor' && (
          <Stat label="Energy stored" value={written(0.5 * e.values.inductance * i * i, READING_INFO.stored)} />
        )}
        {filamentOf(e) && (
          <Stat label="Filament temperature" value={written(instant.kelvin(index) - 273.15, READING_INFO.filament)} />
        )}
        {(e.kind === 'cell' || e.kind === 'battery') && (
          <Stat label="EMF" value={written(sourceVoltage(e, instant.time), READING_INFO.voltage)} />
        )}
      </StatList>
    </div>
  );
}

function CircuitToolbar({
  tool,
  onTool,
  analysis,
  onAnalysis,
}: {
  tool: string;
  onTool: (t: string) => void;
  analysis: 'dc' | 'transient';
  onAnalysis: (a: 'dc' | 'transient') => void;
}) {
  return (
    <div className="shrink-0 space-y-1 border-b border-edge bg-surface-0 px-2 py-1.5">
      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          data-tool="select"
          onClick={() => onTool('select')}
          title="Select and edit parts"
          className={`rounded px-2 py-1 text-2xs transition-colors ${
            tool === 'select' ? 'bg-accent text-white' : 'text-ink-dim hover:bg-surface-2 hover:text-ink'
          }`}
        >
          Select
        </button>
        <span className="mx-0.5 h-4 w-px bg-edge" />
        {PALETTE.map((kind) => {
          const spec = SPEC_BY_KIND.get(kind);
          return (
            <button
              key={kind}
              type="button"
              data-tool={kind}
              onClick={() => onTool(kind)}
              title={spec?.blurb}
              className={`rounded px-2 py-1 text-2xs transition-colors ${
                tool === kind ? 'bg-accent text-white' : 'text-ink-dim hover:bg-surface-2 hover:text-ink'
              }`}
            >
              {spec?.name ?? kind}
            </button>
          );
        })}
      </div>
      <div className="flex items-center gap-2">
        <div className="w-56">
          <SegmentedControl
            size="sm"
            value={analysis}
            onChange={onAnalysis}
            options={[
              { value: 'dc', label: 'Steady state', title: 'Where the circuit settles' },
              { value: 'transient', label: 'Over time', title: 'Play the circuit against the clock' },
            ]}
          />
        </div>
        <span className="truncate text-2xs text-ink-faint">
          {tool === 'select'
            ? 'Click a part to edit it. Drag with the Wire tool to lay a run of wire.'
            : `Click a grid edge to place a ${SPEC_BY_KIND.get(tool as ElementKind)?.name.toLowerCase() ?? 'part'}.`}
        </span>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ panel

export function CircuitPanel({ tab }: { tab: TabState }) {
  const cfg = tab.circuits;
  const setCircuits = useStore((s) => s.setCircuits);
  const patchActive = useStore((s) => s.patchActive);
  const commit = useStore((s) => s.commit);
  const world = cfg.world;
  const selected = world.elements.find((e) => e.id === cfg.selectedId);
  const spec = selected ? SPEC_BY_KIND.get(selected.kind) : undefined;

  const setWorld = (patch: Partial<CircuitWorld>) => {
    commit();
    setCircuits({ world: { ...world, ...patch } });
    patchActive({ timeline: { ...tab.timeline, t: 0 } });
  };

  const updateSelected = (patch: Partial<CircuitElement>) => {
    if (!selected) return;
    setWorld({ elements: world.elements.map((e) => (e.id === selected.id ? { ...e, ...patch } : e)) });
  };

  const setValue = (key: string, value: number) => {
    if (!selected) return;
    setWorld({
      elements: world.elements.map((e) =>
        e.id === selected.id ? { ...e, values: { ...e.values, [key]: value } } : e,
      ),
    });
  };

  const measurable = world.elements.filter((e) => availableReadings(e.kind).length > 0);
  const responds = new Set(world.elements.map((e) => e.kind));

  const dialFor = (id: string) => ({
    dial: cfg.dials.find((d) => d.id === id) ?? null,
    onDial: (dial: Dial | null) => {
      commit();
      setCircuits({ dials: [...cfg.dials.filter((d) => d.id !== id), ...(dial ? [{ ...dial, id }] : [])] });
    },
  });

  return (
    <>
      <Collapsible title="Bench">
        <div>
          <span className="field-label">Analysis</span>
          <SegmentedControl
            value={cfg.analysis}
            onChange={(analysis) => setCircuits({ analysis })}
            options={[
              { value: 'dc', label: 'Steady state' },
              { value: 'transient', label: 'Over time' },
            ]}
          />
        </div>
        <DialField
          label={`Temperature (°C): ${threeFigures(world.temperature)}`}
          hint={responds.has('thermistor') ? undefined : responds.has('bulb') ? 'For thermistors, and for how warm a lamp is before it is lit.' : 'For thermistors. Nothing here is affected by it.'}
          {...dialFor('temperature')}
        >
          <Slider
            value={world.temperature}
            min={SURROUNDINGS.temperature.min}
            max={SURROUNDINGS.temperature.max}
            step={SURROUNDINGS.temperature.step}
            onChange={(temperature) => setWorld({ temperature })}
          />
        </DialField>
        {responds.has('ldr') && (
          <DialField
            label={`Light level (lux): ${threeFigures(world.light ?? SURROUNDINGS.light.default)}`}
            hint="About 10 in a dim street, 500 in a classroom and 10 000 in daylight."
            {...dialFor('light')}
          >
            <Slider
              value={Math.log10(Math.max(1, world.light ?? SURROUNDINGS.light.default))}
              min={Math.log10(SURROUNDINGS.light.min)}
              max={Math.log10(SURROUNDINGS.light.max)}
              step={0.01}
              onChange={(v) => setWorld({ light: 10 ** v })}
            />
          </DialField>
        )}
        {cfg.analysis === 'transient' && (
          <Field
            label="Timestep (s)"
            hint="Zero picks one from the fastest time constant in the circuit."
          >
            <NumberField
              value={world.timestep}
              min={0}
              step={1e-5}
              onChange={(timestep) => setWorld({ timestep: Math.max(0, timestep) })}
            />
          </Field>
        )}
      </Collapsible>

      <Collapsible
        key={selected?.id ?? 'none'}
        title={selected ? (selected.label || spec?.name || 'Part') : 'Nothing selected'}
        defaultOpen={!!selected}
      >
        {!selected && (
          <p className="text-2xs leading-relaxed text-ink-faint">
            Pick a part from the toolbar and click a grid edge to place it, then select it here to set its value.
          </p>
        )}

        {selected && spec && (
          <>
            {spec.blurb && <Callout>{spec.blurb}</Callout>}
            {selected.kind !== 'wire' && selected.kind !== 'ground' && (
              <Field label="Name">
                <TextField value={selected.label} onChange={(label) => updateSelected({ label })} />
              </Field>
            )}

            {selected.kind === 'testwire' && (
              <Field label="Made of">
                <Select
                  value={String(MATERIALS.find((m) => Math.abs(m.rho - selected.values.resistivity) < 1e-9)?.rho ?? '')}
                  onChange={(rho) => rho && setValue('resistivity', Number(rho))}
                  options={[
                    ...(MATERIALS.some((m) => Math.abs(m.rho - selected.values.resistivity) < 1e-9)
                      ? []
                      : [{ value: '', label: 'Something else' }]),
                    ...MATERIALS.map((m) => ({ value: String(m.rho), label: m.name })),
                  ]}
                />
              </Field>
            )}

            {spec.values.map((v) => {
              const dial = dialFor(`${selected.id}.${v.key}`);
              if (v.toggle !== undefined) {
                return (
                  <DialField key={v.key} {...dial} bare>
                    <Toggle
                      label={v.label}
                      hint={v.toggle}
                      checked={selected.values[v.key] >= 0.5}
                      onChange={(on) => setValue(v.key, on ? 1 : 0)}
                    />
                  </DialField>
                );
              }
              return (
                <DialField key={v.key} label={`${v.label}${v.unit ? ` (${v.unit})` : ''}`} {...dial}>
                  <NumberField
                    value={selected.values[v.key] ?? v.default}
                    min={v.min}
                    max={v.max}
                    step={v.step}
                    onChange={(n) => setValue(v.key, n)}
                  />
                  {v.log ? (
                    // A logarithmic slider, because capacitance spans nine
                    // decades and a linear one would spend its whole travel
                    // between 0.9 and 1 farad.
                    <Slider
                      value={Math.log10(Math.max(v.min, selected.values[v.key] ?? v.default))}
                      min={Math.log10(v.min)}
                      max={Math.log10(v.max)}
                      step={0.01}
                      onChange={(n) => setValue(v.key, Math.pow(10, n))}
                    />
                  ) : (
                    <Slider
                      value={selected.values[v.key] ?? v.default}
                      min={v.min}
                      max={v.max}
                      step={v.step}
                      onChange={(n) => setValue(v.key, n)}
                    />
                  )}
                </DialField>
              );
            })}

            <Row>
              {spec.polarised && (
                <Button className="flex-1" onClick={() => updateSelected({ reversed: !selected.reversed })}>
                  <span className="flex items-center justify-center gap-1.5">
                    <IconRefresh size={12} /> Turn it round
                  </span>
                </Button>
              )}
              {selected.kind !== 'ground' && (
                <Button
                  className="flex-1"
                  title="Swap between running across and running down"
                  onClick={() => updateSelected({ orientation: selected.orientation === 'h' ? 'v' : 'h' })}
                >
                  Rotate
                </Button>
              )}
            </Row>

            <Button
              className="w-full"
              onClick={() => {
                setWorld({ elements: world.elements.filter((e) => e.id !== selected.id) });
                setCircuits({
                  selectedId: null,
                  readings: cfg.readings.filter((r) => r.target !== selected.id),
                  dials: cfg.dials.filter((d) => !d.id.startsWith(`${selected.id}.`)),
                });
              }}
            >
              <span className="flex items-center justify-center gap-1.5">
                <IconTrash size={12} /> Remove this part
              </span>
            </Button>
          </>
        )}
      </Collapsible>

      <Collapsible
        title={`Readings${cfg.readings.length ? ` · ${cfg.readings.length}` : ''}`}
        actions={
          <IconButton
            title="Measure something else"
            onClick={() => {
              const target = selected && availableReadings(selected.kind).length ? selected : measurable[0];
              if (!target) return;
              commit();
              setCircuits({
                readings: [
                  ...cfg.readings,
                  {
                    id: uid('read'),
                    kind: availableReadings(target.kind)[0],
                    target: target.id,
                    colour: SERIES_COLOURS[cfg.readings.length % SERIES_COLOURS.length],
                    visible: true,
                  },
                ],
              });
            }}
          >
            <IconPlus size={14} />
          </IconButton>
        }
      >
        {cfg.readings.length === 0 && (
          <p className="text-2xs leading-relaxed text-ink-faint">
            Nothing is being measured. Select a part and add a reading to plot its voltage, current or power.
          </p>
        )}
        <div className="space-y-2">
          {cfg.readings.map((r) => {
            const element = world.elements.find((e) => e.id === r.target);
            const kinds = element ? availableReadings(element.kind) : [];
            return (
              <div key={r.id} className="rounded-md border border-edge bg-surface-1 p-2">
                <div className="mb-1.5 flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: r.colour }} />
                  <span className="flex-1 truncate text-2xs text-ink-dim">{readingLabel(world, r)}</span>
                  <IconButton
                    title={r.visible ? 'Hide from the chart' : 'Show on the chart'}
                    onClick={() =>
                      setCircuits({
                        readings: cfg.readings.map((x) => (x.id === r.id ? { ...x, visible: !x.visible } : x)),
                      })
                    }
                  >
                    {r.visible ? <IconEye size={13} /> : <IconEyeOff size={13} />}
                  </IconButton>
                  <IconButton
                    title="Stop measuring this"
                    onClick={() => {
                      commit();
                      setCircuits({ readings: cfg.readings.filter((x) => x.id !== r.id) });
                    }}
                  >
                    <IconClose size={13} />
                  </IconButton>
                </div>
                <Select
                  value={r.target}
                  onChange={(target) => {
                    const next = world.elements.find((e) => e.id === target);
                    const allowed = next ? availableReadings(next.kind) : [];
                    setCircuits({
                      readings: cfg.readings.map((x) =>
                        x.id === r.id
                          ? { ...x, target, kind: allowed.includes(x.kind) ? x.kind : (allowed[0] ?? 'voltage') }
                          : x,
                      ),
                    });
                  }}
                  options={measurable.map((e) => ({
                    value: e.id,
                    label: e.label || SPEC_BY_KIND.get(e.kind)?.name || e.kind,
                  }))}
                />
                <Select
                  value={r.kind}
                  onChange={(kind) =>
                    setCircuits({
                      readings: cfg.readings.map((x) => (x.id === r.id ? { ...x, kind: kind as ReadingKind } : x)),
                    })
                  }
                  options={kinds.map((k) => ({
                    value: k,
                    label: `${READING_INFO[k].label.replace(/ (of|on|in|by)$/, '')}${READING_INFO[k].unit ? ` (${READING_INFO[k].unit})` : ''}`,
                  }))}
                />
              </div>
            );
          })}
        </div>
        {cfg.analysis === 'transient' && cfg.readings.length > 1 && (
          <>
            <div>
              <span className="field-label">Plot them against</span>
              <SegmentedControl
                value={cfg.plotMode}
                onChange={(plotMode) =>
                  setCircuits({
                    plotMode,
                    // Whatever was chosen before may since have been removed.
                    phaseX: cfg.readings.some((r) => r.id === cfg.phaseX) ? cfg.phaseX : cfg.readings[0].id,
                    phaseY: cfg.readings.some((r) => r.id === cfg.phaseY) ? cfg.phaseY : cfg.readings[1].id,
                  })
                }
                options={[
                  { value: 'time', label: 'Time' },
                  { value: 'phase', label: 'Each other', title: 'Current against voltage, for instance' },
                ]}
              />
            </div>
            {cfg.plotMode === 'phase' && (
              <Row>
                {(['phaseY', 'phaseX'] as const).map((axis) => (
                  <div key={axis} className="min-w-0 flex-1">
                    <span className="field-label">{axis === 'phaseY' ? 'Up' : 'Across'}</span>
                    <Select
                      value={cfg[axis]}
                      onChange={(id) => setCircuits({ [axis]: id })}
                      options={cfg.readings.map((r) => ({ value: r.id, label: readingLabel(world, r) }))}
                    />
                  </div>
                ))}
              </Row>
            )}
          </>
        )}
      </Collapsible>

      <Collapsible title="Display" defaultOpen={false}>
        <Toggle
          label="Animate the current"
          hint="Dots follow the charge round the circuit, faster where the current is larger."
          checked={cfg.showCurrent}
          onChange={(showCurrent) => setCircuits({ showCurrent })}
        />
        {cfg.showCurrent && (
          <div>
            <span className="field-label">The dots are</span>
            <SegmentedControl
              size="sm"
              value={cfg.flowMode}
              onChange={(flowMode) => setCircuits({ flowMode })}
              options={[
                {
                  value: 'conventional',
                  label: 'Conventional current',
                  title: 'Positive charge, leaving the + terminal and going round to the −.',
                },
                {
                  value: 'electron',
                  label: 'Electron flow',
                  title: 'The electrons themselves: negative, so they drift the opposite way — out of the − terminal.',
                },
              ]}
            />
          </div>
        )}
        <Toggle
          label="Node voltages"
          hint="Labels each junction, and colours the wires by potential."
          checked={cfg.showNodeVoltages}
          onChange={(showNodeVoltages) => setCircuits({ showNodeVoltages })}
        />
        <Toggle label="Names" checked={cfg.showNames} onChange={(showNames) => setCircuits({ showNames })} />
        <Toggle
          label="Values and meter readings"
          checked={cfg.showValues}
          onChange={(showValues) => setCircuits({ showValues })}
        />
        <Toggle
          label="Governing equations"
          checked={cfg.showEquations}
          onChange={(showEquations) => setCircuits({ showEquations })}
        />
      </Collapsible>

      <ViewPanel tab={tab} showAxesOptions={false} />

      <Collapsible title="Start over" defaultOpen={false}>
        <Button
          className="w-full"
          onClick={() => {
            commit();
            setCircuits({
              world: { ...world, elements: [] },
              readings: [],
              dials: [],
              taken: [],
              selectedId: null,
            });
            patchActive({ timeline: { ...tab.timeline, t: 0, playing: false } });
          }}
        >
          Clear the board
        </Button>
      </Collapsible>
    </>
  );
}

/** What a test wire can be made of, with its resistivity at room temperature in
 * units of 10⁻⁸ Ω m. */
const MATERIALS = [
  { name: 'Constantan', rho: 49 },
  { name: 'Manganin', rho: 48.2 },
  { name: 'Nichrome', rho: 100 },
  { name: 'Iron', rho: 9.71 },
  { name: 'Tungsten', rho: 5.6 },
  { name: 'Copper', rho: 1.68 },
];

// ------------------------------------------------------------------ export

export function circuitsCsv(tab: TabState): string | null {
  const cfg = tab.circuits;
  const visible = cfg.readings.filter((r) => r.visible);
  if (!visible.length) return null;
  if (cfg.analysis === 'dc' && cfg.taken.length) {
    return toCsv(
      cfg.readings.map((r) => `${readingLabel(cfg.world, r)} (${READING_INFO[r.kind].unit})`),
      cfg.taken.map((row) => cfg.readings.map((r) => row[r.id] ?? '')),
    );
  }
  if (cfg.analysis === 'dc') {
    const netlist = buildNetlist(cfg.world);
    const state = operatingPoint(cfg.world, netlist);
    const rows = visible.map((r) => {
      const i = netlist.active.findIndex((e) => e.id === r.target);
      if (i < 0) return [readingLabel(cfg.world, r), NaN];
      const [v, current] = [state.elementVoltage[i], state.elementCurrent[i]];
      const value = readingValue(netlist.active[i], v, current, r.kind, cfg.world, {
        kelvin: state.filament[i],
        charge: current * tab.timeline.t,
        energy: v * current * tab.timeline.t,
      });
      return [readingLabel(cfg.world, r), value];
    });
    return toCsv(['reading', 'value'], rows);
  }

  const traj = createCircuitTrajectory(cfg.world, tab.timeline.tMax);
  advanceCircuit(traj, tab.timeline.tMax, 2000000);
  const headers = ['t', ...visible.map((r) => `${readingLabel(cfg.world, r)} (${READING_INFO[r.kind].unit})`)];
  const rows: (number | string)[][] = [];
  const stride = Math.max(1, Math.floor(traj.count / 1000));
  for (let k = 0; k < traj.count; k += stride) {
    rows.push([traj.time[k], ...visible.map((r) => readCircuit(traj, r, k))]);
  }
  return toCsv(headers, rows);
}

export { ELEMENT_SPECS };
