import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../core/store';
import { uid } from '../core/defaults';
import { SERIES_COLOURS, type ForceLayout, type MechanicsTool, type TabState } from '../core/types';
import {
  MEASUREMENT_INFO,
  advance,
  createTrajectory,
  measurementLabel,
  prepare,
  readMeasurement,
  sampleAt,
  storesAt,
  suggestedStep,
  wallNeedsFlip,
  type Body,
  type Link,
  type MeasurementKind,
  type MechTrajectory,
  type MechanicsWorld,
  type PreparedWorld,
  type Impact,
  type Pulley,
  type Push,
  type PushShape,
  type SpringActs,
  type Surface,
} from '../core/physics/mechanics';
import { FORCE_COLOURS, forcesAt, largestForce, type ForceKind } from '../core/physics/forces';
import { energyRange, joules } from '../core/physics/energy';
import { analyseMechanics } from '../core/physics/analytic';
import { Plot2D } from '../components/plot/Plot2D';
import { usePlot2DRef } from '../components/shell/PlotContext';
import { useSettingsShown } from '../components/shell/SettingsContext';
import { SandboxLayout } from '../components/sandbox/SandboxLayout';
import { ProbePlot, groupByUnit, type Trace } from '../components/sandbox/ProbePlot';
import { AnalyticCard } from '../components/sandbox/AnalyticCard';
import { EnergyBars } from '../components/sandbox/EnergyBars';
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
  TextField,
  Toggle,
  fmt,
} from '../components/ui/controls';
import { IconClose, IconEye, IconEyeOff, IconPlus, IconTrash } from '../components/ui/Icons';
import type { Layer, PlotScene } from '../plot/scene';
import { withAlpha } from '../plot/scene';
import { toCsv } from '../core/serialize';
import { forceKey, forceLayers, tidyFull } from './forceArrows';

/* The mechanics sandbox.
 *
 * Two halves: a bench you build on, and the instruments watching it. The bench
 * is the ordinary 2D plotting surface with metres for units, which means pan,
 * zoom, grid and axes all come for free and behave exactly as they do in every
 * other tab — a sandbox that invented its own navigation would be the one part
 * of the app that felt foreign.
 *
 * The one rule that shapes everything here: what you build is the state at
 * t = 0. Dragging a mass edits the initial condition, so the clock rewinds and
 * the trajectory is recomputed from scratch. The alternative — letting you
 * shove things around mid-flight — makes for a livelier toy and a useless
 * instrument, because no measurement taken during the run would mean anything.
 */

const TOOL_HINTS: Record<MechanicsTool, string> = {
  select: 'Click to select, drag to move. Everything you move sets the starting position.',
  mass: 'Click to drop a mass.',
  anchor: 'Click to fix a point in space.',
  rod: 'Click two bodies to join them with a rigid rod.',
  rope: 'Click two bodies to join them with a rope — it pulls, but never pushes.',
  spring: 'Click two bodies to connect a spring.',
  surface: 'Drag to draw a surface. Blocks rest on it and slide along it.',
  pulley: 'Click where the peg goes, then the two masses the rope runs between.',
  push: 'Click a mass to push it. Its size, direction and timing are in the panel.',
};

const TOOLS: { id: MechanicsTool; label: string }[] = [
  { id: 'select', label: 'Select' },
  { id: 'mass', label: 'Mass' },
  { id: 'anchor', label: 'Anchor' },
  { id: 'rod', label: 'Rod' },
  { id: 'rope', label: 'Rope' },
  { id: 'spring', label: 'Spring' },
  { id: 'surface', label: 'Surface' },
  { id: 'pulley', label: 'Pulley' },
  { id: 'push', label: 'Push' },
];

// ------------------------------------------------------------------ the run

interface Run {
  prep: PreparedWorld;
  traj: MechTrajectory;
}

/**
 * Holds the trajectory for the current scene, recomputing it whenever the
 * scene changes and extending it as the clock advances.
 *
 * The trajectory is a cache, not derived state: it is expensive, it only ever
 * grows, and scrubbing backwards has to be instant. Keeping it in a ref keyed
 * by a signature of the world gives all three — and because integration is
 * deterministic from t = 0, scrubbing to four seconds and back to one shows
 * exactly the same thing both times, which a live stepper could never promise.
 */
function useRun(world: MechanicsWorld, until: number): { run: Run; ready: boolean } {
  const signature = useMemo(() => JSON.stringify(world), [world]);
  const ref = useRef<{ signature: string; run: Run } | null>(null);
  const [, bump] = useState(0);

  if (!ref.current || ref.current.signature !== signature) {
    const prep = prepare(world);
    ref.current = { signature, run: { prep, traj: createTrajectory(prep) } };
  }
  const run = ref.current.run;

  // A generous but bounded slice per frame: enough that a ten-second timeline
  // is ready almost at once, small enough that a stiff scene cannot lock the
  // window while it integrates.
  const ready = advance(run.traj, until, 6000);

  useEffect(() => {
    if (ready) return;
    const id = requestAnimationFrame(() => bump((n) => n + 1));
    return () => cancelAnimationFrame(id);
  }, [ready, until, signature]);

  return { run, ready };
}

/** What has to stay fixed while the clock runs: how long an arrow is for a given
 * force or speed, and how long a bar is for a given energy. */
interface Scales {
  /** Newtons, and metres per second, in a full-length arrow. */
  force: number;
  speed: number;
  kinds: Set<ForceKind>;
  /** For each mass, whether it only ever goes to and fro along one line. */
  straight: boolean[];
  energy: ReturnType<typeof energyRange>;
}

function scalesOf(traj: MechTrajectory): Scales {
  const n = traj.prep.free.length;
  const stride = Math.max(1, Math.floor(traj.count / 400));
  const kinds = new Set<ForceKind>();
  let fastest = 0;
  for (let k = 0; k < traj.count; k += stride) {
    for (const f of forcesAt(traj, k)) if (!f.onFixed) kinds.add(f.kind);
    for (let i = 0; i < n; i++) {
      fastest = Math.max(fastest, Math.hypot(traj.vel[k * 2 * n + 2 * i], traj.vel[k * 2 * n + 2 * i + 1]));
    }
  }
  const straight = traj.prep.free.map((_, i) => {
    let ax = 0;
    let ay = 0;
    for (let k = 0; k < traj.count; k += stride) {
      const vx = traj.vel[k * 2 * n + 2 * i];
      const vy = traj.vel[k * 2 * n + 2 * i + 1];
      if (Math.hypot(vx, vy) < 0.02 * fastest) continue;
      if (ax === 0 && ay === 0) [ax, ay] = [vx, vy];
      else if (Math.abs(vx * ay - vy * ax) > 0.03 * Math.hypot(vx, vy) * Math.hypot(ax, ay)) return false;
    }
    return true;
  });
  return {
    force: tidyFull(largestForce(traj)),
    speed: tidyFull(fastest),
    kinds,
    straight,
    energy: energyRange(traj),
  };
}

// ------------------------------------------------------------------ drawing

const ANCHOR_COLOUR = '#94a3b8';
const VELOCITY_COLOUR = '#38bdf8';

function springPath(ax: number, ay: number, bx: number, by: number, coils: number, radius: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  const lead = Math.min(0.18 * len, 0.12);
  const body = len - 2 * lead;
  const steps = Math.max(8, coils * 4);
  const xs: number[] = [ax, ax + ux * lead];
  const ys: number[] = [ay, ay + uy * lead];
  for (let i = 1; i < steps; i++) {
    const s = lead + (body * i) / steps;
    const side = i % 2 === 0 ? 0 : i % 4 === 1 ? 1 : -1;
    xs.push(ax + ux * s + nx * side * radius);
    ys.push(ay + uy * s + ny * side * radius);
  }
  xs.push(ax + ux * (len - lead), bx);
  ys.push(ay + uy * (len - lead), by);
  return { xs: Float64Array.from(xs), ys: Float64Array.from(ys) };
}

/** Its own size, unless that would be too small to see in this view. */
const drawnRadius = (b: Body, side: number): number => Math.max(b.radius, side * (b.kind === 'anchor' ? 0.014 : 0.01));

/** Builds every layer of the bench for one instant of the run. */
function buildScene(
  tab: TabState,
  run: Run,
  sampleIndex: number,
  pending: PendingBuild | null,
  scales: Scales,
): PlotScene {
  const cfg = tab.mechanics;
  const world = cfg.world;
  const { prep, traj } = run;
  const n = prep.free.length;
  const layers: Layer[] = [];
  const selected = cfg.selectedId;
  const { viewport } = tab;
  const side = Math.min(viewport.xMax - viewport.xMin, viewport.yMax - viewport.yMin);
  const now = Math.min(sampleIndex, Math.max(0, traj.count - 1));

  const position = (id: string): [number, number] => {
    const i = prep.freeIndexById.get(id);
    const body = world.bodies.find((b) => b.id === id);
    if (i === undefined || traj.count === 0) return body ? [body.x, body.y] : [0, 0];
    const k = Math.min(sampleIndex, traj.count - 1);
    return [traj.pos[k * 2 * n + 2 * i], traj.pos[k * 2 * n + 2 * i + 1]];
  };
  const velocity = (id: string): [number, number] => {
    const i = prep.freeIndexById.get(id);
    if (i === undefined || traj.count === 0) return [0, 0];
    const k = Math.min(sampleIndex, traj.count - 1);
    return [traj.vel[k * 2 * n + 2 * i], traj.vel[k * 2 * n + 2 * i + 1]];
  };

  // ---- surfaces ---------------------------------------------------------
  for (const s of world.surfaces) {
    const dx = s.x1 - s.x0;
    const dy = s.y1 - s.y0;
    const len = Math.hypot(dx, dy) || 1;
    let nx = -dy / len;
    let ny = dx / len;
    if (ny < 0 || (Math.abs(ny) < 1e-12 && nx < 0)) {
      nx = -nx;
      ny = -ny;
    }
    if (s.flip) {
      nx = -nx;
      ny = -ny;
    }
    // Hatching on the solid side, the way it is drawn on a blackboard.
    const hatch: number[] = [];
    const spacing = Math.max(0.12, len / 26);
    const depth = spacing * 0.9;
    for (let d = spacing / 2; d < len; d += spacing) {
      const px = s.x0 + (dx / len) * d;
      const py = s.y0 + (dy / len) * d;
      hatch.push(px, py, px - nx * depth - (dx / len) * depth * 0.6, py - ny * depth - (dy / len) * depth * 0.6);
    }
    layers.push({
      type: 'segments',
      data: Float64Array.from(hatch),
      colour: withAlpha(s.colour, 0.5),
      width: 1,
    });
    layers.push({
      type: 'polyline',
      xs: Float64Array.from([s.x0, s.x1]),
      ys: Float64Array.from([s.y0, s.y1]),
      colour: selected === s.id ? '#8b7cf6' : s.colour,
      width: selected === s.id ? 3.5 : 2.5,
    });
    if (cfg.showValues && (s.muK > 0 || s.muS > 0)) {
      layers.push({
        type: 'text',
        // Under the hatching, a third of the way along: the middle is where the
        // weight of whatever is resting on it tends to be drawn.
        x: s.x0 + dx * 0.3 - nx * (depth + side * 0.03),
        y: s.y0 + dy * 0.3 - ny * (depth + side * 0.03),
        text: `μ ${fmt(s.muK, 2)}`,
        colour: 'rgba(154,163,184,0.9)',
        align: 'center',
        baseline: 'middle',
        size: 10,
      });
    }
  }

  // ---- pulleys ----------------------------------------------------------
  for (const p of world.pulleys) {
    const circle: number[] = [];
    const circleY: number[] = [];
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      circle.push(p.x + p.radius * Math.cos(a));
      circleY.push(p.y + p.radius * Math.sin(a));
    }
    layers.push({
      type: 'polyline',
      xs: Float64Array.from(circle),
      ys: Float64Array.from(circleY),
      colour: selected === p.id ? '#8b7cf6' : p.colour,
      width: 2,
      fill: withAlpha(p.colour, 0.14),
    });
    const [ax, ay] = position(p.a);
    const [bx, by] = position(p.b);
    layers.push({
      type: 'polyline',
      xs: Float64Array.from([ax, p.x, bx]),
      ys: Float64Array.from([ay, p.y, by]),
      colour: '#cbd5e1',
      width: 1.6,
    });
  }

  // ---- links ------------------------------------------------------------
  world.links.forEach((l, index) => {
    const [ax, ay] = position(l.a);
    const [bx, by] = position(l.b);
    const isSelected = selected === l.id;
    if (l.kind === 'spring') {
      const natural = prep.links.find((x) => x.index === index)?.length ?? Math.hypot(bx - ax, by - ay);
      const apart = Math.hypot(bx - ax, by - ay) || 1;
      const colour = isSelected ? '#8b7cf6' : l.colour;
      const width = isSelected ? 2.4 : 1.8;
      if (l.acts === 'pull') {
        // An elastic string is a line, and hangs when nothing stretches it.
        const spare = Math.max(0, natural - apart);
        const sag = spare > 0 ? 0.61 * Math.sqrt(spare * apart) : 0;
        const steps = sag > 0 ? 24 : 1;
        const xs = new Float64Array(steps + 1);
        const ys = new Float64Array(steps + 1);
        for (let i = 0; i <= steps; i++) {
          const s = i / steps;
          xs[i] = ax + (bx - ax) * s;
          ys[i] = ay + (by - ay) * s - 4 * sag * s * (1 - s);
        }
        layers.push({ type: 'polyline', xs, ys, colour, width, alpha: sag > 0 ? 0.6 : 1 });
      } else {
        // One that only pushes stops at its natural length and is left behind,
        // still fixed to the first of the two.
        const reach = l.acts === 'push' ? Math.min(1, natural / apart) : 1;
        const path = springPath(ax, ay, ax + (bx - ax) * reach, ay + (by - ay) * reach, 9, Math.max(0.09, side * 0.012));
        layers.push({ type: 'polyline', xs: path.xs, ys: path.ys, colour, width });
      }
    } else {
      layers.push({
        type: 'polyline',
        xs: Float64Array.from([ax, bx]),
        ys: Float64Array.from([ay, by]),
        colour: isSelected ? '#8b7cf6' : l.colour,
        width: l.kind === 'rod' ? (isSelected ? 4 : 3) : isSelected ? 2.4 : 1.6,
        style: l.kind === 'rope' ? 'solid' : 'solid',
        alpha: l.kind === 'rope' ? 0.85 : 1,
      });
    }
  });

  // ---- trails -----------------------------------------------------------
  if (cfg.showTrails && traj.count > 1) {
    const from = Math.max(0, Math.min(sampleIndex, traj.count - 1) - 900);
    const to = Math.min(sampleIndex, traj.count - 1);
    if (to > from) {
      for (let i = 0; i < n; i++) {
        const body = prep.free[i];
        const xs = new Float64Array(to - from + 1);
        const ys = new Float64Array(to - from + 1);
        for (let k = from; k <= to; k++) {
          xs[k - from] = traj.pos[k * 2 * n + 2 * i];
          ys[k - from] = traj.pos[k * 2 * n + 2 * i + 1];
        }
        layers.push({ type: 'polyline', xs, ys, colour: withAlpha(body.colour, 0.35), width: 1.2 });
      }
    }
  }

  // ---- a parachute, once it has opened ------------------------------------
  if (
    world.dragMode !== 'none' &&
    typeof world.dragChangeAt === 'number' &&
    (world.dragLater ?? 0) > world.dragCoefficient &&
    traj.count > 0 &&
    traj.time[now] >= world.dragChangeAt
  ) {
    for (const b of world.bodies) {
      if (b.kind !== 'mass') continue;
      const [x, y] = position(b.id);
      const [vx, vy] = velocity(b.id);
      const speed = Math.hypot(vx, vy);
      const [ux, uy] = speed > 1e-6 ? [-vx / speed, -vy / speed] : [0, 1];
      const r = Math.max(drawnRadius(b, side) * 2.2, side * 0.05);
      const cx = x + ux * r * 1.5;
      const cy = y + uy * r * 1.5;
      const xs: number[] = [x];
      const ys: number[] = [y];
      for (let i = 0; i <= 20; i++) {
        const a = Math.PI * (i / 20);
        xs.push(cx + r * (Math.cos(a) * uy + Math.sin(a) * ux));
        ys.push(cy + r * (-Math.cos(a) * ux + Math.sin(a) * uy));
      }
      xs.push(x);
      ys.push(y);
      layers.push({ type: 'polyline', xs: Float64Array.from(xs), ys: Float64Array.from(ys), colour: '#e2e8f0', width: 1.6, fill: 'rgba(226,232,240,0.12)' });
    }
  }

  // ---- bodies -----------------------------------------------------------
  for (const b of world.bodies) {
    const [x, y] = b.kind === 'mass' ? position(b.id) : [b.x, b.y];
    const isSelected = selected === b.id;
    if (b.kind === 'anchor') {
      const r = drawnRadius(b, side);
      layers.push({
        type: 'polyline',
        xs: Float64Array.from([x - r, x + r, x + r, x - r, x - r]),
        ys: Float64Array.from([y - r, y - r, y + r, y + r, y - r]),
        colour: isSelected ? '#8b7cf6' : ANCHOR_COLOUR,
        width: 2,
        closed: true,
        fill: withAlpha(ANCHOR_COLOUR, 0.35),
      });
    } else {
      const r = drawnRadius(b, side);
      const xs: number[] = [];
      const ys: number[] = [];
      if (b.shape === 'block') {
        // Square on to whatever it is resting on.
        const i = prep.freeIndexById.get(b.id);
        const under = i === undefined || traj.count === 0 ? -1 : traj.contactSurface[now * n + i];
        const s = under >= 0 ? prep.surfaces.find((q) => q.index === under) : undefined;
        const [ux, uy] = s ? [s.ux, s.uy] : [1, 0];
        for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]]) {
          xs.push(x + r * (a * ux - c * uy));
          ys.push(y + r * (a * uy + c * ux));
        }
      } else {
        for (let i = 0; i <= 44; i++) {
          const a = (i / 44) * Math.PI * 2;
          xs.push(x + r * Math.cos(a));
          ys.push(y + r * Math.sin(a));
        }
      }
      layers.push({
        type: 'polyline',
        xs: Float64Array.from(xs),
        ys: Float64Array.from(ys),
        colour: isSelected ? '#ffffff' : b.colour,
        width: isSelected ? 2.5 : 1.5,
        closed: true,
        fill: withAlpha(b.colour, 0.75),
      });
    }
    if (cfg.showValues && b.label && b.kind === 'mass' && !cfg.showForces) {
      // Underneath, where nothing else is when there are no weights to draw.
      layers.push({
        type: 'text',
        x,
        y: y - drawnRadius(b, side) - side * 0.05,
        text: `${b.label} · ${fmt(b.mass, 3)} kg`,
        colour: 'rgba(226,232,240,0.95)',
        align: 'center',
        baseline: 'middle',
        size: 11,
        background: 'rgba(11,13,18,0.72)',
        keepIn: true,
      });
    } else if (cfg.showValues && b.label && b.kind === 'mass') {
      // Off a left hand corner, because the names of upright forces go to the
      // right of them: the top one where there is something to rest on, and the
      // bottom one otherwise, out of the way of whatever it is hanging from.
      const resting = world.surfaces.length > 0;
      const r = drawnRadius(b, side) * 0.8;
      layers.push({
        type: 'text',
        x: x - r - side * 0.01,
        y: resting ? y + r + side * 0.03 : y - r - side * 0.025,
        text: `${b.label} · ${fmt(b.mass, 3)} kg`,
        colour: 'rgba(226,232,240,0.95)',
        align: 'right',
        baseline: 'middle',
        size: 11,
        background: 'rgba(11,13,18,0.72)',
        keepIn: true,
      });
    } else if (cfg.showValues && b.label) {
      layers.push({
        type: 'marker',
        x,
        y,
        label: b.label,
        colour: withAlpha(b.colour, 0.95),
        radius: 0,
        offset: [10, -12],
      });
    }
  }

  // ---- force and velocity arrows ---------------------------------------
  const onlyOne = cfg.forcesOn;
  if (cfg.showVelocities && traj.count > 0) {
    // Shorter than the force arrows: there is one for each mass, often in a row.
    const metres = (0.18 * side) / scales.speed;
    let row = -1;
    for (const b of world.bodies) {
      if (b.kind !== 'mass') continue;
      row++;
      if (onlyOne && b.id !== onlyOne) continue;
      const [x, y] = position(b.id);
      const [vx, vy] = velocity(b.id);
      const speed = Math.hypot(vx, vy);
      if (speed < 1e-3 * scales.speed) continue;
      const ux = vx / speed;
      const uy = vy / speed;
      // Along one line, it goes above the mass, or to the right of one going up
      // or down, since the forces are usually along that line too. Each mass has
      // it a little further off than the last: two going along together would
      // otherwise have one arrow lying on top of the other. On a curve it starts
      // from the mass, where it can be seen to be a tangent.
      const inLine = scales.straight[row];
      const aside = inLine ? drawnRadius(b, side) + side * (0.045 + 0.05 * (n > 1 ? row % 3 : 0)) : 0;
      const start = inLine ? 0 : drawnRadius(b, side);
      const flip = Math.abs(uy) > Math.abs(ux) ? (uy > 0 ? 1 : -1) : ux > 0 ? -1 : 1;
      const x0 = x + ux * start + uy * aside * flip;
      const y0 = y + uy * start - ux * aside * flip;
      const dx = vx * metres;
      const dy = vy * metres;
      layers.push({
        type: 'arrows',
        arrows: [{ x: x0 + dx / 2, y: y0 + dy / 2, dx, dy, speed }],
        colour: VELOCITY_COLOUR,
        width: 2.2,
        headSize: 8,
      });
      if (cfg.showForceValues) {
        const places = scales.speed >= 50 ? 0 : scales.speed >= 5 ? 1 : 2;
        layers.push({
          type: 'text',
          x: x0 + dx + ux * side * 0.015,
          y: y0 + dy + uy * side * 0.03,
          text: `${speed.toFixed(places)} m/s`,
          colour: VELOCITY_COLOUR,
          align: Math.abs(ux) < 0.3 ? 'center' : ux > 0 ? 'left' : 'right',
          baseline: 'middle',
          size: 11,
          bold: true,
          background: 'rgba(11,13,18,0.72)',
          keepIn: true,
        });
      }
    }
  }

  if (cfg.showForces && traj.count > 0) {
    layers.push(
      ...forceLayers(forcesAt(traj, now), {
        layout: cfg.forceLayout,
        full: cfg.forceScale > 0 ? cfg.forceScale : scales.force,
        values: cfg.showForceValues,
        resultant: cfg.showResultant,
        velocities: cfg.showVelocities,
        pairs: cfg.showForcePairs,
        only: onlyOne,
        viewport,
        radiusOf: (id) => {
          const b = world.bodies.find((q) => q.id === id);
          return b ? drawnRadius(b, side) : 0;
        },
        nameOf: (id) =>
          (world.surfaces.find((q) => q.id === id) ??
            world.pulleys.find((q) => q.id === id) ??
            world.bodies.find((q) => q.id === id))?.label || 'the other end',
      }),
    );
  }

  // ---- what the current tool is waiting for -----------------------------
  if (pending?.kind === 'link' && pending.from) {
    const [x, y] = position(pending.from);
    layers.push({ type: 'points', xs: Float64Array.from([x]), ys: Float64Array.from([y]), colour: '#8b7cf6', radius: 7, shape: 'circle', alpha: 0.5 });
  }
  if (pending?.kind === 'surface' && pending.start && pending.current) {
    layers.push({
      type: 'polyline',
      xs: Float64Array.from([pending.start[0], pending.current[0]]),
      ys: Float64Array.from([pending.start[1], pending.current[1]]),
      colour: '#8b7cf6',
      width: 2,
      style: 'dashed',
    });
  }

  return {
    viewport: tab.viewport,
    layers,
    showGrid: tab.showGrid,
    showMinorGrid: tab.showMinorGrid,
    showAxes: tab.showAxes,
    xLabel: 'x (m)',
    yLabel: 'y (m)',
    // Labelled arrows are their own key.
    legend: cfg.showForces && !cfg.showForceValues ? forceKey(scales.kinds, cfg.showResultant) : undefined,
  };
}

// ------------------------------------------------------------------ surface

type PendingBuild =
  | { kind: 'link'; linkKind: 'rod' | 'rope' | 'spring'; from: string | null }
  | { kind: 'surface'; start: [number, number] | null; current: [number, number] | null }
  | { kind: 'pulley'; at: [number, number] | null; first: string | null };

export function MechanicsSurface({ tab }: { tab: TabState }) {
  const cfg = tab.mechanics;
  const setMechanics = useStore((s) => s.setMechanics);
  const patchActive = useStore((s) => s.patchActive);
  const setViewport = useStore((s) => s.setViewport);
  const commit = useStore((s) => s.commit);
  const plotRef = usePlot2DRef();
  const settingsShown = useSettingsShown();
  const [pending, setPending] = useState<PendingBuild | null>(null);
  const dragRef = useRef<{ id: string; dx: number; dy: number } | null>(null);

  const { run, ready } = useRun(cfg.world, tab.timeline.tMax);
  const sampleIndex = sampleAt(run.traj, tab.timeline.t);
  useSquareScales(plotRef, tab.viewport);

  const snap = useCallback(
    (v: number) => (cfg.snap > 0 ? Math.round(v / cfg.snap) * cfg.snap : v),
    [cfg.snap],
  );

  /** Any edit to the scene rewinds the clock — see the note at the top. */
  const editWorld = useCallback(
    (patch: Partial<MechanicsWorld>, alsoSelect?: string | null) => {
      commit();
      setMechanics({
        world: { ...cfg.world, ...patch },
        ...(alsoSelect !== undefined ? { selectedId: alsoSelect } : {}),
      });
      patchActive({ timeline: { ...tab.timeline, t: 0, playing: false } });
    },
    [commit, setMechanics, cfg.world, patchActive, tab.timeline],
  );

  const hitTest = useCallback(
    (x: number, y: number): string | null => {
      const world = cfg.world;
      const tolerance = (tab.viewport.xMax - tab.viewport.xMin) * 0.012;
      // Where things are on the screen, which part way through a run is not
      // where they started.
      const { prep, traj } = run;
      const k = Math.min(sampleIndex, traj.count - 1);
      const place = (b: Body): { x: number; y: number } => {
        const i = prep.freeIndexById.get(b.id);
        if (i === undefined || k < 0) return b;
        const at = k * 2 * prep.free.length + 2 * i;
        return { x: traj.pos[at], y: traj.pos[at + 1] };
      };
      for (const b of world.bodies) {
        const at = place(b);
        if (Math.hypot(at.x - x, at.y - y) <= Math.max(b.radius, tolerance)) return b.id;
      }
      for (const p of world.pulleys) {
        if (Math.hypot(p.x - x, p.y - y) <= Math.max(p.radius, tolerance)) return p.id;
      }
      const near = (ax: number, ay: number, bx: number, by: number) => {
        const dx = bx - ax;
        const dy = by - ay;
        const len2 = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2));
        return Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
      };
      for (const l of world.links) {
        const a = world.bodies.find((b) => b.id === l.a);
        const b = world.bodies.find((x2) => x2.id === l.b);
        if (!a || !b) continue;
        const from = place(a);
        const to = place(b);
        if (near(from.x, from.y, to.x, to.y) <= tolerance) return l.id;
      }
      for (const s of world.surfaces) {
        if (near(s.x0, s.y0, s.x1, s.y1) <= tolerance) return s.id;
      }
      return null;
    },
    [cfg.world, tab.viewport, run, sampleIndex],
  );

  const addBody = useCallback(
    (kind: 'mass' | 'anchor', x: number, y: number) => {
      const count = cfg.world.bodies.filter((b) => b.kind === kind).length + 1;
      const body: Body = {
        id: uid(kind),
        kind,
        x: snap(x),
        y: snap(y),
        vx: 0,
        vy: 0,
        mass: kind === 'mass' ? 1 : 0,
        radius: kind === 'mass' ? 0.18 : 0.09,
        label: kind === 'mass' ? `Mass ${count}` : `Anchor ${count}`,
        colour: kind === 'mass' ? SERIES_COLOURS[(count - 1) % SERIES_COLOURS.length] : ANCHOR_COLOUR,
      };
      editWorld({ bodies: [...cfg.world.bodies, body] }, body.id);
    },
    [cfg.world.bodies, editWorld, snap],
  );

  const onPointerDown = useCallback(
    (e: { x: number; y: number; button: number }): boolean => {
      if (e.button !== 0) return false;
      const tool = cfg.tool;

      if (tool === 'select') {
        const hit = hitTest(e.x, e.y);
        setMechanics({ selectedId: hit });
        if (hit) {
          const body = cfg.world.bodies.find((b) => b.id === hit);
          if (body) {
            dragRef.current = { id: hit, dx: body.x - e.x, dy: body.y - e.y };
            return true;
          }
          const pulley = cfg.world.pulleys.find((p) => p.id === hit);
          if (pulley) {
            dragRef.current = { id: hit, dx: pulley.x - e.x, dy: pulley.y - e.y };
            return true;
          }
        }
        return false;
      }

      if (tool === 'mass' || tool === 'anchor') {
        addBody(tool, e.x, e.y);
        return true;
      }

      if (tool === 'push') {
        const body = cfg.world.bodies.find((b) => b.id === hitTest(e.x, e.y));
        if (body?.kind !== 'mass') return true;
        const push = makePush(cfg.world, body.id);
        editWorld({ pushes: [...(cfg.world.pushes ?? []), push] }, body.id);
        return true;
      }

      if (tool === 'rod' || tool === 'rope' || tool === 'spring') {
        const hit = hitTest(e.x, e.y);
        const body = cfg.world.bodies.find((b) => b.id === hit);
        if (!body) return true;
        const current = pending?.kind === 'link' ? pending : null;
        if (!current?.from) {
          setPending({ kind: 'link', linkKind: tool, from: body.id });
          return true;
        }
        if (current.from === body.id) {
          setPending(null);
          return true;
        }
        const count = cfg.world.links.length + 1;
        const link: Link = {
          id: uid(tool),
          kind: tool,
          a: current.from,
          b: body.id,
          length: null,
          stiffness: tool === 'spring' ? 60 : 0,
          damping: 0,
          label: `${tool[0].toUpperCase()}${tool.slice(1)} ${count}`,
          colour: tool === 'spring' ? '#38bdf8' : '#cbd5e1',
        };
        setPending(null);
        editWorld({ links: [...cfg.world.links, link] }, link.id);
        return true;
      }

      if (tool === 'surface') {
        setPending({ kind: 'surface', start: [snap(e.x), snap(e.y)], current: [snap(e.x), snap(e.y)] });
        return true;
      }

      if (tool === 'pulley') {
        const current = pending?.kind === 'pulley' ? pending : null;
        if (!current?.at) {
          setPending({ kind: 'pulley', at: [snap(e.x), snap(e.y)], first: null });
          return true;
        }
        const hit = hitTest(e.x, e.y);
        const body = cfg.world.bodies.find((b) => b.id === hit);
        if (!body) return true;
        if (!current.first) {
          setPending({ ...current, first: body.id });
          return true;
        }
        if (current.first === body.id) return true;
        const pulley: Pulley = {
          id: uid('pulley'),
          x: current.at[0],
          y: current.at[1],
          a: current.first,
          b: body.id,
          length: null,
          radius: 0.2,
          label: `Pulley ${cfg.world.pulleys.length + 1}`,
          colour: ANCHOR_COLOUR,
        };
        setPending(null);
        editWorld({ pulleys: [...cfg.world.pulleys, pulley] }, pulley.id);
        return true;
      }

      return false;
    },
    [cfg.tool, cfg.world, hitTest, setMechanics, addBody, pending, editWorld, snap],
  );

  const onPointerMove = useCallback(
    (e: { x: number; y: number }) => {
      if (pending?.kind === 'surface' && pending.start) {
        setPending({ ...pending, current: [snap(e.x), snap(e.y)] });
        return;
      }
      const drag = dragRef.current;
      if (!drag) return;
      const x = snap(e.x + drag.dx);
      const y = snap(e.y + drag.dy);
      const body = cfg.world.bodies.find((b) => b.id === drag.id);
      if (body) {
        setMechanics({
          world: {
            ...cfg.world,
            bodies: cfg.world.bodies.map((b) => (b.id === drag.id ? { ...b, x, y } : b)),
          },
        });
        patchActive({ timeline: { ...tab.timeline, t: 0 } });
        return;
      }
      const pulley = cfg.world.pulleys.find((p) => p.id === drag.id);
      if (pulley) {
        setMechanics({
          world: {
            ...cfg.world,
            pulleys: cfg.world.pulleys.map((p) => (p.id === drag.id ? { ...p, x, y } : p)),
          },
        });
        patchActive({ timeline: { ...tab.timeline, t: 0 } });
      }
    },
    [pending, snap, cfg.world, setMechanics, patchActive, tab.timeline],
  );

  const onPointerUp = useCallback(
    (e: { x: number; y: number }) => {
      if (dragRef.current) {
        dragRef.current = null;
        // One undo entry for the whole drag, not one per frame.
        commit();
        return;
      }
      if (pending?.kind === 'surface' && pending.start) {
        const x1 = snap(e.x);
        const y1 = snap(e.y);
        if (Math.hypot(x1 - pending.start[0], y1 - pending.start[1]) > 0.05) {
          const surface: Surface = {
            id: uid('surface'),
            x0: pending.start[0],
            y0: pending.start[1],
            x1,
            y1,
            muK: 0.2,
            muS: 0.3,
            restitution: 0,
            flip: wallNeedsFlip(pending.start[0], pending.start[1], x1, y1, cfg.world.bodies),
            label: `Surface ${cfg.world.surfaces.length + 1}`,
            colour: ANCHOR_COLOUR,
          };
          editWorld({ surfaces: [...cfg.world.surfaces, surface] }, surface.id);
        }
        setPending(null);
      }
    },
    [pending, snap, cfg.world, editWorld, commit],
  );

  useEffect(() => {
    setPending(null);
  }, [cfg.tool]);

  // The whole run is worked out before it is played, so these are settled from
  // the first frame and do not shift as it goes.
  const samples = run.traj.count;
  const scales = useMemo(() => scalesOf(run.traj), [run, samples]);
  const scene = useMemo(
    () => buildScene(tab, run, sampleIndex, pending, scales),
    [tab, run, sampleIndex, pending, scales],
  );

  const analytic = useMemo(() => analyseMechanics(cfg.world, run.prep), [cfg.world, run.prep]);

  const traces = useMemo((): Trace[] => {
    const { traj } = run;
    if (traj.count < 1) return [];
    // Deliberately not "wait until there are two samples": at t = 0 that leaves
    // the whole instruments column blank on a freshly opened tab, which reads
    // as a broken panel rather than as a chart waiting for the clock.
    const upTo = Math.min(sampleIndex, traj.count - 1);
    // One in every few samples: 240 Hz is far more resolution than a chart a
    // few hundred pixels wide can show, and drawing all of it just makes the
    // line thicker and the frame slower.
    const stride = Math.max(1, Math.floor(upTo / 1200));
    const points = Math.floor(upTo / stride) + 1;
    return cfg.measurements
      .filter((m) => m.visible)
      .map((m) => {
        const xs = new Float64Array(points);
        const ys = new Float64Array(points);
        for (let i = 0; i < points; i++) {
          const k = Math.min(upTo, i * stride);
          xs[i] = traj.time[k];
          ys[i] = readMeasurement(traj, m, k);
        }
        const info = MEASUREMENT_INFO[m.kind];
        const overlay =
          analytic.overlay && analytic.overlay.kind === m.kind && analytic.overlay.target === m.target
            ? analytic.overlay
            : null;
        let predicted: Float64Array | undefined;
        if (overlay) {
          predicted = new Float64Array(points);
          for (let i = 0; i < points; i++) predicted[i] = overlay.fn(xs[i]);
        }
        return {
          id: m.id,
          label: measurementLabel(cfg.world, m),
          unit: info.unit,
          colour: m.colour,
          xs,
          ys,
          predicted,
          predictedLabel: overlay?.label,
        };
      });
  }, [run, sampleIndex, cfg.measurements, cfg.world, analytic]);

  const groups = useMemo(() => groupByUnit(traces), [traces]);

  /* Axes that hold for the whole run. A graph whose axes grow with it seems to
   * slow down and flatten as it is drawn, and a slope read off it half way
   * through is a different slope a second later. */
  const ranges = useMemo(() => {
    const { traj } = run;
    const out = new Map<string, [number, number]>();
    const stride = Math.max(1, Math.floor(traj.count / 1500));
    for (const m of cfg.measurements) {
      if (!m.visible) continue;
      let low = Infinity;
      let high = -Infinity;
      for (let k = 0; k < traj.count; k += stride) {
        const value = readMeasurement(traj, m, k);
        if (!Number.isFinite(value)) continue;
        low = Math.min(low, value);
        high = Math.max(high, value);
      }
      if (low <= high) out.set(m.id, [low, high]);
    }
    return out;
  }, [run, samples, cfg.measurements]);
  const rangeOf = (ids: string[]): [number, number] | undefined => {
    const each = ids.map((id) => ranges.get(id)).filter((r): r is [number, number] => r !== undefined);
    return each.length ? [Math.min(...each.map((r) => r[0])), Math.max(...each.map((r) => r[1]))] : undefined;
  };
  const wholeRun: [number, number] = [0, Math.max(1e-6, tab.timeline.tMax)];

  // One measurement against another: a force–extension graph, a phase portrait.
  const against = useMemo(() => {
    if (cfg.plotMode !== 'phase') return null;
    const x = cfg.measurements.find((m) => m.id === cfg.phaseX);
    const y = cfg.measurements.find((m) => m.id === cfg.phaseY);
    if (!x || !y) return null;
    const { traj } = run;
    const upTo = Math.min(sampleIndex, traj.count - 1);
    if (upTo < 0) return null;
    const stride = Math.max(1, Math.floor(upTo / 1500));
    const at: number[] = [];
    for (let k = 0; k < upTo; k += stride) at.push(k);
    at.push(upTo);
    return {
      x,
      y,
      xs: Float64Array.from(at, (k) => readMeasurement(traj, x, k)),
      ys: Float64Array.from(at, (k) => readMeasurement(traj, y, k)),
    };
  }, [cfg.plotMode, cfg.phaseX, cfg.phaseY, cfg.measurements, run, sampleIndex, samples]);

  const stores = samples ? storesAt(run.traj, Math.min(sampleIndex, samples - 1)) : null;
  const impact = useMemo(() => {
    const t = tab.timeline.t + 1e-9;
    let last: Impact | null = null;
    for (const hit of run.traj.impacts) if (hit.j >= 0 && hit.t <= t) last = hit;
    return last;
  }, [run, samples, tab.timeline.t]);

  return (
    <SandboxLayout
      storageKey="mechanics"
      canvas={
        <div className="flex h-full w-full flex-col">
          {settingsShown && (
            <Toolbar tool={cfg.tool} onTool={(tool) => setMechanics({ tool })} pending={pending} />
          )}
          <div className="relative min-h-0 flex-1">
            <Plot2D
              ref={plotRef}
              scene={scene}
              onViewportChange={setViewport}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              readout={(x, y) => `${x.toFixed(2)} m, ${y.toFixed(2)} m`}
            />
            {run.prep.problems.length > 0 && (
              <div className="pointer-events-none absolute inset-x-3 bottom-3">
                <Callout kind="warn">{run.prep.problems[0]}</Callout>
              </div>
            )}
            {!ready && (
              <div className="pointer-events-none absolute right-3 top-3 rounded bg-surface-0/85 px-2 py-1 text-2xs text-ink-faint">
                simulating…
              </div>
            )}
          </div>
        </div>
      }
      instruments={
        <>
          {cfg.showEnergy && stores && (
            <div className="border-b border-edge">
              <EnergyBars now={stores} {...scales.energy} />
            </div>
          )}
          {cfg.showImpact && impact && <ImpactTable prep={run.prep} impact={impact} />}
          <div className="border-b border-edge px-3 py-2">
            <h3 className="text-xs font-semibold text-ink">Measurements</h3>
            {(!traces.length || traces.some((t) => t.predicted)) && (
              <p className="mt-0.5 text-2xs text-ink-faint">
                {traces.length
                  ? 'Dashed lines are the analytic prediction.'
                  : 'Add something to measure from the panel on the left.'}
              </p>
            )}
          </div>
          {against && (
            <ProbePlot
              traces={[
                {
                  id: 'against',
                  label: measurementLabel(cfg.world, against.y),
                  unit: axisName(against.y.kind),
                  colour: against.y.colour,
                  xs: against.xs,
                  ys: against.ys,
                },
              ]}
              xLabel={axisName(against.x.kind)}
              cursorTime={null}
              height={255}
              xRange={rangeOf([against.x.id])}
              yRange={rangeOf([against.y.id])}
              dot
            />
          )}
          {!against && groups.map((group, i) => (
            <ProbePlot
              key={group.map((t) => t.id).join('|') || i}
              traces={group}
              xLabel="t (s)"
              xRange={wholeRun}
              yRange={rangeOf(group.map((t) => t.id))}
              cursorTime={run.traj.count ? run.traj.time[Math.min(sampleIndex, run.traj.count - 1)] : null}
              height={Math.max(140, Math.round(320 / Math.max(1, groups.length)))}
            />
          ))}
          {groups.length === 0 && (
            <p className="px-3 py-6 text-center text-2xs text-ink-faint">
              {cfg.measurements.length
                ? 'Press play, or drag the timeline, and the traces appear here.'
                : 'Nothing is being recorded yet.'}
            </p>
          )}

          {cfg.showEquations && <AnalyticCard result={analytic} />}
        </>
      }
    />
  );
}

/** "Extension (m)": what an axis is called when it is not time. */
function axisName(kind: MeasurementKind): string {
  const { label, unit } = MEASUREMENT_INFO[kind];
  return `${label} (${unit})`;
}

/** A push on a mass, of a size that will visibly move it. */
function makePush(world: MechanicsWorld, body: string): Push {
  const mass = world.bodies.find((b) => b.id === body)?.mass ?? 1;
  const others = (world.pushes ?? []).length;
  return {
    id: uid('push'),
    body,
    size: Number((5 * mass).toPrecision(2)),
    angle: 0,
    shape: 'steady',
    from: 0,
    to: null,
    frequency: 1,
    label: others ? `Push ${others + 1}` : 'Push',
    colour: FORCE_COLOURS.push,
  };
}

/**
 * The bookkeeping of one collision: what each mass had just before, what it had
 * just after, and the total, which is the same twice.
 *
 * Along a line it is one signed number each, right or up being positive. Off
 * the line it is two, and each of them balances by itself.
 */
function ImpactTable({ prep, impact }: { prep: PreparedWorld; impact: Impact }) {
  const pair = [impact.i, impact.j];
  const speeds = [...impact.before, ...impact.after];
  const most = Math.max(...speeds.map(Math.abs), 1e-9);
  const level = Math.max(...speeds.filter((_, i) => i % 2 === 1).map(Math.abs)) < 1e-6 * most;
  const upright = Math.max(...speeds.filter((_, i) => i % 2 === 0).map(Math.abs)) < 1e-6 * most;
  const ways = level ? [0] : upright ? [1] : [0, 1];

  const p = (from: Impact['before'], which: number, way: number) => prep.mass[pair[which]] * from[2 * which + way];
  const kinetic = (from: Impact['before']) =>
    [0, 1].reduce((sum, w) => sum + 0.5 * prep.mass[pair[w]] * (from[2 * w] ** 2 + from[2 * w + 1] ** 2), 0);
  const biggest = Math.max(...[0, 1].flatMap((w) => ways.flatMap((way) => [Math.abs(p(impact.before, w, way)), Math.abs(p(impact.after, w, way))])));
  const places = biggest >= 1000 ? 0 : biggest >= 100 ? 1 : biggest >= 1 ? 2 : 3;
  const show = (v: number) => (Number(v.toFixed(places)) === 0 ? (0).toFixed(places) : v.toFixed(places)).replace('-', '−');
  const before = kinetic(impact.before);

  return (
    <div className="border-b border-edge px-3 py-2.5" data-impact-table>
      <h3 className="text-xs font-semibold text-ink">
        Collision at {impact.t.toFixed(2)} s
      </h3>
      {ways.map((way) => (
        <table key={way} className="mt-1.5 w-full text-2xs tabular-nums">
          <thead>
            <tr className="text-ink-faint">
              <th className="text-left font-normal">Momentum {way === 0 ? 'to the right' : 'upwards'} (kg·m/s)</th>
              <th className="w-16 text-right font-normal">before</th>
              <th className="w-16 text-right font-normal">after</th>
            </tr>
          </thead>
          <tbody>
            {pair.map((index, which) => (
              <tr key={index} className="text-ink-dim">
                <td className="flex items-center gap-1.5 py-px">
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: prep.free[index].colour }} />
                  <span className="truncate">{prep.free[index].label}</span>
                </td>
                <td className="text-right">{show(p(impact.before, which, way))}</td>
                <td className="text-right">{show(p(impact.after, which, way))}</td>
              </tr>
            ))}
            <tr className="border-t border-edge font-semibold text-ink">
              <td className="py-px">Total</td>
              <td className="text-right">{show(p(impact.before, 0, way) + p(impact.before, 1, way))}</td>
              <td className="text-right">{show(p(impact.after, 0, way) + p(impact.after, 1, way))}</td>
            </tr>
          </tbody>
        </table>
      ))}
      <p className="mt-1.5 text-2xs text-ink-faint">
        Kinetic energy {joules(before, before)} before, {joules(kinetic(impact.after), before)} after.
      </p>
    </div>
  );
}

function Toolbar({
  tool,
  onTool,
  pending,
}: {
  tool: MechanicsTool;
  onTool: (t: MechanicsTool) => void;
  pending: PendingBuild | null;
}) {
  const hint =
    pending?.kind === 'link' && pending.from
      ? 'Now click the body at the other end.'
      : pending?.kind === 'pulley' && pending.at && !pending.first
        ? 'Now click the first mass.'
        : pending?.kind === 'pulley' && pending.first
          ? 'Now click the second mass.'
          : TOOL_HINTS[tool];

  return (
    <div className="flex shrink-0 flex-wrap items-center gap-1 border-b border-edge bg-surface-0 px-2 py-1.5">
      {TOOLS.map((t) => (
        <button
          key={t.id}
          type="button"
          data-tool={t.id}
          onClick={() => onTool(t.id)}
          title={TOOL_HINTS[t.id]}
          className={`rounded px-2 py-1 text-2xs transition-colors ${
            tool === t.id ? 'bg-accent text-white' : 'text-ink-dim hover:bg-surface-2 hover:text-ink'
          }`}
        >
          {t.label}
        </button>
      ))}
      <span className="ml-1 truncate text-2xs text-ink-faint">{hint}</span>
    </div>
  );
}

// ------------------------------------------------------------------ panel

export function MechanicsPanel({ tab }: { tab: TabState }) {
  const cfg = tab.mechanics;
  const setMechanics = useStore((s) => s.setMechanics);
  const patchActive = useStore((s) => s.patchActive);
  const commit = useStore((s) => s.commit);
  const world = cfg.world;

  const setWorld = (patch: Partial<MechanicsWorld>) => {
    commit();
    setMechanics({ world: { ...world, ...patch } });
    patchActive({ timeline: { ...tab.timeline, t: 0 } });
  };

  const selected = cfg.selectedId;
  const body = world.bodies.find((b) => b.id === selected);
  const link = world.links.find((l) => l.id === selected);
  const surface = world.surfaces.find((s) => s.id === selected);
  const pulley = world.pulleys.find((p) => p.id === selected);
  const pushes = world.pushes ?? [];
  const masses = world.bodies.filter((b) => b.kind === 'mass');
  const editLink = (id: string, patch: Partial<Link>) =>
    setWorld({ links: world.links.map((l) => (l.id === id ? { ...l, ...patch } : l)) });
  const editPush = (id: string, patch: Partial<Push>) =>
    setWorld({ pushes: pushes.map((p) => (p.id === id ? { ...p, ...patch } : p)) });

  const remove = () => {
    if (!selected) return;
    setWorld({
      bodies: world.bodies.filter((b) => b.id !== selected),
      // Anything attached to a body that has gone must go with it, or the
      // scene would fail to prepare and the whole tab would show an error
      // instead of the thing the user was building.
      links: world.links.filter((l) => l.id !== selected && l.a !== selected && l.b !== selected),
      surfaces: world.surfaces.filter((s) => s.id !== selected),
      pulleys: world.pulleys.filter((p) => p.id !== selected && p.a !== selected && p.b !== selected),
      pushes: pushes.filter((p) => p.body !== selected),
    });
    setMechanics({
      selectedId: null,
      measurements: cfg.measurements.filter((m) => m.target !== selected),
    });
  };

  const targets = [
    ...world.bodies.filter((b) => b.kind === 'mass').map((b) => ({ id: b.id, label: b.label, scope: 'body' as const })),
    ...world.links.map((l) => ({ id: l.id, label: l.label, scope: 'link' as const })),
    ...world.pulleys.map((p) => ({ id: p.id, label: p.label, scope: 'link' as const })),
  ];

  return (
    <>
      <Collapsible title="Experiment">
        <Field label="Gravity" hint="9.81 on Earth, 1.62 on the Moon, 0 in deep space.">
          <Row>
            <NumberField value={world.gravity} step={0.1} min={0} onChange={(gravity) => setWorld({ gravity })} />
            <Button
              className="shrink-0"
              title="Set gravity to zero"
              onClick={() => setWorld({ gravity: world.gravity === 0 ? 9.81 : 0 })}
            >
              {world.gravity === 0 ? 'Earth' : 'Zero'}
            </Button>
          </Row>
          <Slider value={world.gravity} min={0} max={25} step={0.01} onChange={(gravity) => setWorld({ gravity })} />
        </Field>

        <div>
          <span className="field-label">Air resistance</span>
          <SegmentedControl
            value={world.dragMode}
            onChange={(dragMode) => setWorld({ dragMode })}
            options={[
              { value: 'none', label: 'None' },
              { value: 'linear', label: 'Linear', title: 'Drag proportional to speed — Stokes’ law' },
              { value: 'quadratic', label: 'Square', title: 'Drag proportional to speed squared — the everyday case' },
            ]}
          />
        </div>
        {world.dragMode !== 'none' && (
          <Field label="Drag coefficient">
            <Slider
              value={world.dragCoefficient}
              min={0}
              max={2}
              step={0.001}
              onChange={(dragCoefficient) => setWorld({ dragCoefficient })}
            />
            <NumberField
              value={world.dragCoefficient}
              min={0}
              step={0.01}
              onChange={(dragCoefficient) => setWorld({ dragCoefficient })}
            />
          </Field>
        )}
        {world.dragMode !== 'none' && (
          <>
            <Toggle
              label="Parachute"
              hint="The drag coefficient changes part way through."
              checked={typeof world.dragChangeAt === 'number'}
              onChange={(on) =>
                setWorld(
                  on
                    ? { dragChangeAt: 2, dragLater: Number((world.dragCoefficient * 20).toPrecision(2)) }
                    : { dragChangeAt: null },
                )
              }
            />
            {typeof world.dragChangeAt === 'number' && (
              <Row>
                <div className="flex-1">
                  <span className="field-label">Opens at (s)</span>
                  <NumberField
                    value={world.dragChangeAt}
                    min={0}
                    step={0.5}
                    onChange={(dragChangeAt) => setWorld({ dragChangeAt })}
                  />
                </div>
                <div className="flex-1">
                  <span className="field-label">New coefficient</span>
                  <NumberField
                    value={world.dragLater ?? 1}
                    min={0}
                    step={0.1}
                    onChange={(dragLater) => setWorld({ dragLater })}
                  />
                </div>
              </Row>
            )}
          </>
        )}

        <Toggle
          label="Masses hit each other"
          hint="Off, they pass straight through."
          checked={world.collide ?? false}
          onChange={(collide) => setWorld({ collide })}
        />
        {world.collide && masses.length > 1 && (
          <Field
            label="Bounciness e between masses"
            hint="0 and they move off together; 1 and no kinetic energy is lost. They meet as smooth discs, so nothing spins."
          >
            <Row>
              <Slider value={world.bounce ?? 1} min={0} max={1} step={0.01} onChange={(bounce) => setWorld({ bounce })} />
              <span className="w-9 shrink-0 text-right text-2xs tabular-nums text-ink-dim">{(world.bounce ?? 1).toFixed(2)}</span>
            </Row>
          </Field>
        )}

        <Field label="Grid snap" hint="Positions round to this spacing while you drag.">
          <Select
            value={String(cfg.snap)}
            onChange={(v) => setMechanics({ snap: Number(v) })}
            options={[
              { value: '0', label: 'Off' },
              { value: '0.1', label: '0.1 m' },
              { value: '0.25', label: '0.25 m' },
              { value: '0.5', label: '0.5 m' },
              { value: '1', label: '1 m' },
            ]}
          />
        </Field>
      </Collapsible>

      <Collapsible key={selected ?? 'none'} title={selected ? 'Selected piece' : 'Nothing selected'} defaultOpen={!!selected}>
        {!selected && (
          <p className="text-2xs leading-relaxed text-ink-faint">
            Click a mass, rod, spring, surface or pulley on the bench to edit what it is made of.
          </p>
        )}

        {body && (
          <>
            <Field label="Name">
              <TextField
                value={body.label}
                onChange={(label) =>
                  setWorld({ bodies: world.bodies.map((b) => (b.id === body.id ? { ...b, label } : b)) })
                }
              />
            </Field>
            {body.kind === 'mass' && (
              <>
                <Field label="Mass (kg)">
                  <NumberField
                    value={body.mass}
                    min={0.001}
                    step={0.1}
                    onChange={(mass) =>
                      setWorld({ bodies: world.bodies.map((b) => (b.id === body.id ? { ...b, mass } : b)) })
                    }
                  />
                </Field>
                <Row>
                  <div className="flex-1">
                    <span className="field-label">Start x</span>
                    <NumberField
                      value={body.x}
                      step={0.1}
                      onChange={(x) => setWorld({ bodies: world.bodies.map((b) => (b.id === body.id ? { ...b, x } : b)) })}
                    />
                  </div>
                  <div className="flex-1">
                    <span className="field-label">Start y</span>
                    <NumberField
                      value={body.y}
                      step={0.1}
                      onChange={(y) => setWorld({ bodies: world.bodies.map((b) => (b.id === body.id ? { ...b, y } : b)) })}
                    />
                  </div>
                </Row>
                <Row>
                  <div className="flex-1">
                    <span className="field-label">Start vₓ</span>
                    <NumberField
                      value={body.vx}
                      step={0.5}
                      onChange={(vx) => setWorld({ bodies: world.bodies.map((b) => (b.id === body.id ? { ...b, vx } : b)) })}
                    />
                  </div>
                  <div className="flex-1">
                    <span className="field-label">Start v_y</span>
                    <NumberField
                      value={body.vy}
                      step={0.5}
                      onChange={(vy) => setWorld({ bodies: world.bodies.map((b) => (b.id === body.id ? { ...b, vy } : b)) })}
                    />
                  </div>
                </Row>
                <div>
                  <span className="field-label">Drawn as</span>
                  <SegmentedControl
                    value={body.shape ?? 'ball'}
                    onChange={(shape) =>
                      setWorld({ bodies: world.bodies.map((b) => (b.id === body.id ? { ...b, shape } : b)) })
                    }
                    options={[
                      { value: 'ball', label: 'Ball' },
                      { value: 'block', label: 'Block', title: 'Drawn square. It still meets things as a disc of the same width.' },
                    ]}
                  />
                </div>
                <Field label="Radius (m)" hint="Drawing size, and how far its centre sits off a surface.">
                  <Slider
                    value={body.radius}
                    min={0.02}
                    max={1}
                    step={0.01}
                    onChange={(radius) =>
                      setWorld({ bodies: world.bodies.map((b) => (b.id === body.id ? { ...b, radius } : b)) })
                    }
                  />
                </Field>
              </>
            )}
            {body.kind === 'anchor' && (
              <Row>
                <div className="flex-1">
                  <span className="field-label">x</span>
                  <NumberField
                    value={body.x}
                    step={0.1}
                    onChange={(x) => setWorld({ bodies: world.bodies.map((b) => (b.id === body.id ? { ...b, x } : b)) })}
                  />
                </div>
                <div className="flex-1">
                  <span className="field-label">y</span>
                  <NumberField
                    value={body.y}
                    step={0.1}
                    onChange={(y) => setWorld({ bodies: world.bodies.map((b) => (b.id === body.id ? { ...b, y } : b)) })}
                  />
                </div>
              </Row>
            )}
          </>
        )}

        {link && (
          <>
            <Field label="Name">
              <TextField
                value={link.label}
                onChange={(label) =>
                  setWorld({ links: world.links.map((l) => (l.id === link.id ? { ...l, label } : l)) })
                }
              />
            </Field>
            <Field
              label={link.kind === 'spring' ? 'Natural length (m)' : 'Length (m)'}
              hint="Leave it on Auto to use however far apart the two ends are."
            >
              <Row>
                <NumberField
                  value={link.length ?? distanceBetween(world, link.a, link.b)}
                  step={0.1}
                  min={0.01}
                  onChange={(length) =>
                    setWorld({ links: world.links.map((l) => (l.id === link.id ? { ...l, length } : l)) })
                  }
                />
                <Button
                  className="shrink-0"
                  variant={link.length === null ? 'accent' : 'default'}
                  title="Measure the length from the current layout instead of fixing it"
                  onClick={() =>
                    setWorld({
                      links: world.links.map((l) =>
                        l.id === link.id ? { ...l, length: l.length === null ? distanceBetween(world, l.a, l.b) : null } : l,
                      ),
                    })
                  }
                >
                  Auto
                </Button>
              </Row>
            </Field>
            {link.kind === 'spring' && (
              <>
                <Field label="Stiffness k (N/m)">
                  <NumberField
                    value={link.stiffness}
                    min={0.1}
                    step={5}
                    onChange={(stiffness) =>
                      setWorld({ links: world.links.map((l) => (l.id === link.id ? { ...l, stiffness } : l)) })
                    }
                  />
                  <Slider
                    value={link.stiffness}
                    min={1}
                    max={400}
                    step={1}
                    onChange={(stiffness) =>
                      setWorld({ links: world.links.map((l) => (l.id === link.id ? { ...l, stiffness } : l)) })
                    }
                  />
                </Field>
                <div>
                  <span className="field-label">It can</span>
                  <SegmentedControl
                    value={link.acts ?? 'both'}
                    onChange={(acts: SpringActs) => editLink(link.id, { acts, ...(acts === 'push' ? { limit: null } : {}) })}
                    options={[
                      { value: 'both', label: 'Push and pull' },
                      { value: 'push', label: 'Push', title: 'Resting against the second mass, not fixed to it: a spring that launches things' },
                      { value: 'pull', label: 'Pull', title: 'An elastic string: slack until it is stretched' },
                    ]}
                  />
                </div>
                {link.acts !== 'push' && (
                  <Toggle
                    label="Limit of proportionality"
                    hint="Stretched past it, the spring gives more easily and stays stretched."
                    checked={typeof link.limit === 'number'}
                    onChange={(on) => editLink(link.id, { limit: on ? 10 : null })}
                  />
                )}
                {typeof link.limit === 'number' && link.acts !== 'push' && (
                  <Field
                    label="Limit (N)"
                    hint={`Reached at an extension of ${fmt(link.limit / Math.max(1e-9, link.stiffness), 3)} m. The curve past it is a typical one, not measured from a particular spring, and the elastic limit is taken to be the same point.`}
                  >
                    <NumberField value={link.limit} min={0.01} step={1} onChange={(limit) => editLink(link.id, { limit })} />
                  </Field>
                )}
                <Field label="Damping c (N·s/m)" hint="A dashpot alongside the spring. Zero oscillates forever.">
                  <Slider
                    value={link.damping}
                    min={0}
                    max={30}
                    step={0.05}
                    onChange={(damping) =>
                      setWorld({ links: world.links.map((l) => (l.id === link.id ? { ...l, damping } : l)) })
                    }
                  />
                </Field>
              </>
            )}
            <Callout>
              {link.kind === 'rod'
                ? 'A rigid rod: it holds its length exactly, and can push as well as pull.'
                : link.kind === 'rope'
                  ? 'A rope goes slack rather than pushing, and never stretches past its length.'
                  : link.acts === 'push'
                    ? 'It pushes the two apart until it reaches its natural length, then lets go of the second one.'
                    : link.acts === 'pull'
                      ? 'It pulls once it is longer than its natural length, and hangs slack when it is not.'
                      : typeof link.limit === 'number'
                        ? 'F = kx as far as its limit. Past that the graph curves, and it does not come all the way back.'
                        : 'A spring obeys F = −kx about its natural length.'}
            </Callout>
          </>
        )}

        {surface && (
          <>
            <Field label="Name">
              <TextField
                value={surface.label}
                onChange={(label) =>
                  setWorld({ surfaces: world.surfaces.map((s) => (s.id === surface.id ? { ...s, label } : s)) })
                }
              />
            </Field>
            <Field label="Kinetic friction μₖ">
              <Slider
                value={surface.muK}
                min={0}
                max={1.5}
                step={0.01}
                onChange={(muK) =>
                  setWorld({
                    surfaces: world.surfaces.map((s) =>
                      s.id === surface.id ? { ...s, muK, muS: Math.max(muK, s.muS) } : s,
                    ),
                  })
                }
              />
            </Field>
            <Field label="Static friction μₛ" hint="Always at least μₖ. A block slips once tan(slope) exceeds it.">
              <Slider
                value={surface.muS}
                min={0}
                max={1.5}
                step={0.01}
                onChange={(muS) =>
                  setWorld({
                    surfaces: world.surfaces.map((s) => (s.id === surface.id ? { ...s, muS: Math.max(muS, s.muK) } : s)),
                  })
                }
              />
            </Field>
            <Field label="Bounciness e" hint="0 sticks, 1 returns to the height it was dropped from.">
              <Slider
                value={surface.restitution}
                min={0}
                max={1}
                step={0.01}
                onChange={(restitution) =>
                  setWorld({
                    surfaces: world.surfaces.map((s) => (s.id === surface.id ? { ...s, restitution } : s)),
                  })
                }
              />
            </Field>
            <Row>
              <div className="flex-1">
                <span className="field-label">From x</span>
                <NumberField
                  value={surface.x0}
                  step={0.25}
                  onChange={(x0) =>
                    setWorld({ surfaces: world.surfaces.map((s) => (s.id === surface.id ? { ...s, x0 } : s)) })
                  }
                />
              </div>
              <div className="flex-1">
                <span className="field-label">From y</span>
                <NumberField
                  value={surface.y0}
                  step={0.25}
                  onChange={(y0) =>
                    setWorld({ surfaces: world.surfaces.map((s) => (s.id === surface.id ? { ...s, y0 } : s)) })
                  }
                />
              </div>
            </Row>
            <Row>
              <div className="flex-1">
                <span className="field-label">To x</span>
                <NumberField
                  value={surface.x1}
                  step={0.25}
                  onChange={(x1) =>
                    setWorld({ surfaces: world.surfaces.map((s) => (s.id === surface.id ? { ...s, x1 } : s)) })
                  }
                />
              </div>
              <div className="flex-1">
                <span className="field-label">To y</span>
                <NumberField
                  value={surface.y1}
                  step={0.25}
                  onChange={(y1) =>
                    setWorld({ surfaces: world.surfaces.map((s) => (s.id === surface.id ? { ...s, y1 } : s)) })
                  }
                />
              </div>
            </Row>
            <Toggle
              label="Solid on the other side"
              hint="Which face things rest on. Anything coming from the other side passes through."
              checked={surface.flip}
              onChange={(flip) =>
                setWorld({ surfaces: world.surfaces.map((s) => (s.id === surface.id ? { ...s, flip } : s)) })
              }
            />
          </>
        )}

        {pulley && (
          <>
            <Field label="Name">
              <TextField
                value={pulley.label}
                onChange={(label) =>
                  setWorld({ pulleys: world.pulleys.map((p) => (p.id === pulley.id ? { ...p, label } : p)) })
                }
              />
            </Field>
            <Field label="Rope length (m)" hint="Auto measures it from where the two masses start.">
              <Row>
                <NumberField
                  value={pulley.length ?? ropeLength(world, pulley)}
                  step={0.1}
                  min={0.1}
                  onChange={(length) =>
                    setWorld({ pulleys: world.pulleys.map((p) => (p.id === pulley.id ? { ...p, length } : p)) })
                  }
                />
                <Button
                  className="shrink-0"
                  variant={pulley.length === null ? 'accent' : 'default'}
                  title="Measure the rope from the current layout instead of fixing it"
                  onClick={() =>
                    setWorld({
                      pulleys: world.pulleys.map((p) =>
                        p.id === pulley.id ? { ...p, length: p.length === null ? ropeLength(world, p) : null } : p,
                      ),
                    })
                  }
                >
                  Auto
                </Button>
              </Row>
            </Field>
            <Callout>
              Modelled as a rope over a frictionless peg with no mass of its own. Hang both masses directly below it and
              you have a textbook Atwood machine; put them to either side and they will swing, which is what a real rope
              over a real nail does.
            </Callout>
          </>
        )}

        {selected && (
          <Button className="w-full" onClick={remove}>
            <span className="flex items-center justify-center gap-1.5">
              <IconTrash size={12} /> Remove this piece
            </span>
          </Button>
        )}
      </Collapsible>

      <Collapsible
        // Opens itself when the first one is added, wherever it was added from.
        key={`pushes-${tab.id}-${pushes.length > 0}`}
        title={`Pushes${pushes.length ? ` · ${pushes.length}` : ''}`}
        defaultOpen={pushes.length > 0}
        actions={
          <IconButton
            title="Add a push"
            disabled={!masses.length}
            onClick={() => {
              const target = body?.kind === 'mass' ? body.id : masses[0]?.id;
              if (target) setWorld({ pushes: [...pushes, makePush(world, target)] });
            }}
          >
            <IconPlus size={14} />
          </IconButton>
        }
      >
        {pushes.length === 0 && (
          <p className="text-2xs leading-relaxed text-ink-faint">
            A hand, an engine or a motor: a force from outside. Add one here, or choose Push and click a mass.
          </p>
        )}
        {pushes.map((p) => (
          <PushCard
            key={p.id}
            push={p}
            masses={masses}
            onChange={(patch) => editPush(p.id, patch)}
            onRemove={() => setWorld({ pushes: pushes.filter((q) => q.id !== p.id) })}
          />
        ))}
        {pushes.length > 0 && (
          <Field
            label="Chemical store at the start (J)"
            hint="What whoever is pushing has to give. The pushes stop when it is empty. 0 leaves it uncounted, and the total then rises by the work done."
          >
            <NumberField value={world.chemical ?? 0} min={0} step={10} onChange={(chemical) => setWorld({ chemical })} />
          </Field>
        )}
      </Collapsible>

      <Collapsible
        title={`Measure${cfg.measurements.length ? ` · ${cfg.measurements.length}` : ''}`}
        actions={
          <IconButton
            title="Record something else"
            onClick={() => {
              const first = targets[0];
              commit();
              setMechanics({
                measurements: [
                  ...cfg.measurements,
                  {
                    id: uid('meas'),
                    kind: (first?.scope === 'link' ? 'force' : 'y') as MeasurementKind,
                    target: first?.id ?? '',
                    colour: SERIES_COLOURS[cfg.measurements.length % SERIES_COLOURS.length],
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
        {cfg.measurements.length === 0 && (
          <p className="text-2xs leading-relaxed text-ink-faint">
            Nothing is being recorded. Add an angle, a tension or an energy and it appears on the chart as the clock
            runs.
          </p>
        )}
        <div className="space-y-2">
          {cfg.measurements.map((m) => {
            const scope = MEASUREMENT_INFO[m.kind]?.scope ?? 'body';
            const options = Object.entries(MEASUREMENT_INFO).map(([kind, info]) => ({
              value: kind,
              label: `${info.label}${info.unit ? ` (${info.unit})` : ''}`,
            }));
            const valid = targets.filter((t) => (scope === 'link' ? t.scope === 'link' : t.scope === 'body'));
            return (
              <div key={m.id} className="rounded-md border border-edge bg-surface-1 p-2">
                <div className="mb-1.5 flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: m.colour }} />
                  <span className="flex-1 truncate text-2xs text-ink-dim">{measurementLabel(world, m)}</span>
                  <IconButton
                    title={m.visible ? 'Hide from the chart' : 'Show on the chart'}
                    onClick={() =>
                      setMechanics({
                        measurements: cfg.measurements.map((x) => (x.id === m.id ? { ...x, visible: !x.visible } : x)),
                      })
                    }
                  >
                    {m.visible ? <IconEye size={13} /> : <IconEyeOff size={13} />}
                  </IconButton>
                  <IconButton
                    title="Stop recording this"
                    onClick={() => {
                      commit();
                      setMechanics({ measurements: cfg.measurements.filter((x) => x.id !== m.id) });
                    }}
                  >
                    <IconClose size={13} />
                  </IconButton>
                </div>
                <Select
                  value={m.kind}
                  onChange={(kind) => {
                    const nextScope = MEASUREMENT_INFO[kind as MeasurementKind].scope;
                    const stillValid =
                      nextScope === 'world' ||
                      targets.some(
                        (t) => t.id === m.target && (nextScope === 'link' ? t.scope === 'link' : t.scope === 'body'),
                      );
                    const fallback = targets.find((t) => (nextScope === 'link' ? t.scope === 'link' : t.scope === 'body'));
                    setMechanics({
                      measurements: cfg.measurements.map((x) =>
                        x.id === m.id
                          ? { ...x, kind: kind as MeasurementKind, target: stillValid ? x.target : (fallback?.id ?? '') }
                          : x,
                      ),
                    });
                  }}
                  options={options}
                />
                {scope !== 'world' && (
                  <Select
                    value={m.target}
                    onChange={(target) =>
                      setMechanics({
                        measurements: cfg.measurements.map((x) => (x.id === m.id ? { ...x, target } : x)),
                      })
                    }
                    options={valid.map((t) => ({ value: t.id, label: t.label }))}
                  />
                )}
              </div>
            );
          })}
        </div>
        {cfg.measurements.length > 1 && (
          <>
            <div>
              <span className="field-label">Plot them against</span>
              <SegmentedControl
                value={cfg.plotMode}
                onChange={(plotMode) =>
                  setMechanics({
                    plotMode,
                    // Whatever was chosen before may since have been removed.
                    phaseX: cfg.measurements.some((m) => m.id === cfg.phaseX) ? cfg.phaseX : cfg.measurements[0].id,
                    phaseY: cfg.measurements.some((m) => m.id === cfg.phaseY) ? cfg.phaseY : cfg.measurements[1].id,
                  })
                }
                options={[
                  { value: 'time', label: 'Time' },
                  { value: 'phase', label: 'Each other' },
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
                      onChange={(id) => setMechanics({ [axis]: id })}
                      options={cfg.measurements.map((m) => ({ value: m.id, label: measurementLabel(world, m) }))}
                    />
                  </div>
                ))}
              </Row>
            )}
          </>
        )}
      </Collapsible>

      <Collapsible title="Display" defaultOpen={false}>
        <Toggle label="Force arrows" checked={cfg.showForces} onChange={(showForces) => setMechanics({ showForces })} />
        {cfg.showForces && (
          <div className="space-y-2.5 border-l border-edge pl-2.5">
            <Toggle
              label="Names and sizes"
              checked={cfg.showForceValues}
              onChange={(showForceValues) => setMechanics({ showForceValues })}
            />
            <Toggle
              label="Resultant"
              hint="The one force that would do the same as all of them."
              checked={cfg.showResultant}
              onChange={(showResultant) => setMechanics({ showResultant })}
            />
            <Toggle
              label="The other half of each pair"
              hint="Equal and opposite, on the surface, peg or fixed point."
              checked={cfg.showForcePairs}
              onChange={(showForcePairs) => setMechanics({ showForcePairs })}
            />
            <div>
              <span className="field-label">Lay them out</span>
              <Select
                value={cfg.forceLayout}
                onChange={(forceLayout: ForceLayout) => setMechanics({ forceLayout })}
                options={[
                  { value: 'apart', label: 'Each from the edge of the mass' },
                  { value: 'parts', label: 'Split into level and upright parts' },
                  { value: 'slope', label: 'Split along the surface it is on' },
                  { value: 'chain', label: 'Tip to tail, so that they add up' },
                ]}
              />
            </div>
            {masses.length > 1 && (
              <Field label="On">
                <Select
                  value={cfg.forcesOn}
                  onChange={(forcesOn) => setMechanics({ forcesOn })}
                  options={[{ value: '', label: 'Every mass' }, ...masses.map((b) => ({ value: b.id, label: b.label }))]}
                />
              </Field>
            )}
            <Field
              label="Full-length arrow (N)"
              hint="0 suits the arrows to this run. Set it to compare two runs at one scale."
            >
              <NumberField value={cfg.forceScale} min={0} step={10} onChange={(forceScale) => setMechanics({ forceScale })} />
            </Field>
          </div>
        )}
        <Toggle
          label="Velocity arrows"
          checked={cfg.showVelocities}
          onChange={(showVelocities) => setMechanics({ showVelocities })}
        />
        <Toggle label="Trails" checked={cfg.showTrails} onChange={(showTrails) => setMechanics({ showTrails })} />
        <Toggle
          label="Energy stores"
          hint="Everything friction, drag, damping and impacts take from the motion goes in one thermal store. It does not say which object is warmer."
          checked={cfg.showEnergy}
          onChange={(showEnergy) => setMechanics({ showEnergy })}
        />
        {cfg.showEnergy && world.gravity > 0 && (
          <Field label="Heights measured from (m)" hint="Where the gravitational store counts as empty.">
            <NumberField value={world.datum ?? 0} step={0.5} onChange={(datum) => setWorld({ datum })} />
          </Field>
        )}
        <Toggle
          label="Momentum before and after a collision"
          checked={cfg.showImpact}
          onChange={(showImpact) => setMechanics({ showImpact })}
        />
        <Toggle
          label="Governing equations"
          checked={cfg.showEquations}
          onChange={(showEquations) => setMechanics({ showEquations })}
        />
        <Toggle
          label="Labels on the bench"
          checked={cfg.showValues}
          onChange={(showValues) => setMechanics({ showValues })}
        />
      </Collapsible>

      <ViewPanel tab={tab} />

      <Collapsible title="Start over" defaultOpen={false}>
        <Button
          className="w-full"
          onClick={() => {
            commit();
            setMechanics({
              world: { ...world, bodies: [], links: [], surfaces: [], pulleys: [], pushes: [] },
              measurements: [],
              selectedId: null,
            });
            patchActive({ timeline: { ...tab.timeline, t: 0, playing: false } });
          }}
        >
          Clear the bench
        </Button>
      </Collapsible>
    </>
  );
}

const PUSH_SHAPES: { value: PushShape; label: string; title: string }[] = [
  { value: 'steady', label: 'Steady', title: 'The same size all the time it is on' },
  { value: 'build', label: 'Builds', title: 'Grows evenly to full size, then stays there' },
  { value: 'pulse', label: 'Up, back', title: 'Grows to full size half way through, then fades away' },
  { value: 'repeat', label: 'Repeats', title: 'Back and forth, again and again' },
];

/** One push: what it acts on, how hard, which way, and when. */
function PushCard({
  push,
  masses,
  onChange,
  onRemove,
}: {
  push: Push;
  masses: Body[];
  onChange: (patch: Partial<Push>) => void;
  onRemove: () => void;
}) {
  const mass = masses.find((b) => b.id === push.body)?.mass ?? 1;
  const needsEnd = push.shape === 'build' || push.shape === 'pulse';
  return (
    <div className="space-y-2 rounded-md border border-edge bg-surface-1 p-2" data-push={push.id}>
      <div className="flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: push.colour }} />
        <div className="min-w-0 flex-1">
          <Select
            value={push.body}
            onChange={(body) => onChange({ body })}
            options={masses.map((b) => ({ value: b.id, label: `On ${b.label}` }))}
          />
        </div>
        <IconButton title="Remove this push" onClick={onRemove}>
          <IconTrash size={13} />
        </IconButton>
      </div>
      <Field label="Size (N)">
        <NumberField value={push.size} min={0} step={1} onChange={(size) => onChange({ size: Math.max(0, size) })} />
        <Slider
          value={push.size}
          min={0}
          max={Math.max(20 * mass, push.size)}
          step={Math.max(0.01, Number((0.05 * mass).toPrecision(1)))}
          onChange={(size) => onChange({ size })}
        />
      </Field>
      <Field label="Direction (°)" hint="Anticlockwise from “to the right”.">
        <Row>
          <NumberField value={push.angle} step={5} onChange={(angle) => onChange({ angle })} />
          {([['→', 0], ['↑', 90], ['←', 180], ['↓', 270]] as const).map(([mark, angle]) => (
            <Button
              key={angle}
              className="shrink-0 px-2"
              variant={((push.angle % 360) + 360) % 360 === angle ? 'accent' : 'default'}
              title={`${angle}°`}
              onClick={() => onChange({ angle })}
            >
              {mark}
            </Button>
          ))}
        </Row>
      </Field>
      <SegmentedControl
        value={push.shape}
        onChange={(shape: PushShape) =>
          onChange({ shape, ...((shape === 'build' || shape === 'pulse') && push.to === null ? { to: push.from + 1 } : {}) })
        }
        options={PUSH_SHAPES}
      />
      <Row>
        <div className="flex-1">
          <span className="field-label">Starts (s)</span>
          <NumberField value={push.from} min={0} step={0.5} onChange={(from) => onChange({ from: Math.max(0, from) })} />
        </div>
        {(needsEnd || push.to !== null) && (
          <div className="flex-1">
            <span className="field-label">{push.shape === 'build' ? 'Full size at (s)' : 'Stops (s)'}</span>
            <NumberField value={push.to ?? push.from + 1} min={0} step={0.5} onChange={(to) => onChange({ to })} />
          </div>
        )}
        {push.shape === 'repeat' && (
          <div className="flex-1">
            <span className="field-label">Per second (Hz)</span>
            <NumberField
              value={push.frequency}
              min={0}
              step={0.1}
              onChange={(frequency) => onChange({ frequency: Math.max(0, frequency) })}
            />
          </div>
        )}
      </Row>
      {!needsEnd && (
        <Toggle
          label="Stops part way through"
          checked={push.to !== null}
          onChange={(stops) => onChange({ to: stops ? push.from + 1 : null })}
        />
      )}
    </div>
  );
}

function distanceBetween(world: MechanicsWorld, a: string, b: string): number {
  const ba = world.bodies.find((x) => x.id === a);
  const bb = world.bodies.find((x) => x.id === b);
  return ba && bb ? Math.hypot(ba.x - bb.x, ba.y - bb.y) : 1;
}

function ropeLength(world: MechanicsWorld, p: Pulley): number {
  const a = world.bodies.find((x) => x.id === p.a);
  const b = world.bodies.find((x) => x.id === p.b);
  if (!a || !b) return 1;
  return Math.hypot(a.x - p.x, a.y - p.y) + Math.hypot(b.x - p.x, b.y - p.y);
}

// ------------------------------------------------------------------ export

export function mechanicsCsv(tab: TabState): string | null {
  const cfg = tab.mechanics;
  const visible = cfg.measurements.filter((m) => m.visible);
  if (!visible.length) return null;
  const prep = prepare(cfg.world);
  if (prep.problems.length) return null;
  const traj = createTrajectory(prep, suggestedStep(prep));
  advance(traj, tab.timeline.tMax, 400000);

  const headers = ['t', ...visible.map((m) => `${measurementLabel(cfg.world, m)} (${MEASUREMENT_INFO[m.kind].unit})`)];
  const rows: (number | string)[][] = [];
  // A CSV of a quarter of a million rows helps nobody; a thousand is plenty
  // to re-plot elsewhere and opens in a spreadsheet without complaint.
  const stride = Math.max(1, Math.floor(traj.count / 1000));
  for (let k = 0; k < traj.count; k += stride) {
    rows.push([traj.time[k], ...visible.map((m) => readMeasurement(traj, m, k))]);
  }
  return toCsv(headers, rows);
}
