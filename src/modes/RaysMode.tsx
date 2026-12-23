import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useStore } from '../core/store';
import { uid } from '../core/defaults';
import type { Dial, RaysConfig, TabState, Viewport } from '../core/types';
import {
  firstMeeting,
  followRay,
  lensImage,
  MEDIA,
  OPTIC_BY_KIND,
  OPTIC_SPECS,
  opticDial,
  opticValues,
  outline,
  outlinePoints,
  principalRays,
  raysFrom,
  wavefronts,
  WHITE,
  type Meeting,
  type Optic,
  type OpticKind,
  type RayTrace,
} from '../core/physics/optics';
import { appearance, css, lightPath, nameOf, spectral, strengthAt, WAVELENGTHS, type Tint } from '../core/physics/colour';
import { alongRay, CORE, EARTH, earthRay, firstArrival, INNER_CORE, seismogram, shadows, type EarthRay, type WaveKind } from '../core/physics/earth';
import { RAY_VIEW_BY_ID, RAY_VIEWS, type RayView } from '../core/physics/rayViews';
import type { AnalyticResult } from '../core/physics/analytic';
import { Plot2D } from '../components/plot/Plot2D';
import { usePlot2DRef } from '../components/shell/PlotContext';
import { useSettingsShown } from '../components/shell/SettingsContext';
import { AnalyticCard } from '../components/sandbox/AnalyticCard';
import { Dials, type DialView } from '../components/sandbox/Dials';
import { ProbePlot } from '../components/sandbox/ProbePlot';
import { SandboxLayout } from '../components/sandbox/SandboxLayout';
import { dialView, SettingFields } from '../components/sandbox/SettingFields';
import { TakenReadings } from '../components/sandbox/TakenReadings';
import { useSquareScales } from '../components/sandbox/useSquareScales';
import { ViewPanel } from '../components/panels/ViewPanel';
import { Button, Callout, Collapsible, Field, NumberField, Row, SegmentedControl, Select, Slider, Stat, StatList, TextField, Toggle } from '../components/ui/controls';
import { IconTrash } from '../components/ui/Icons';
import type { Layer, PlotScene } from '../plot/scene';
import { toCsv } from '../core/serialize';
import { threeFigures } from './circuitUnits';
import { arrow, closed, disc, headOn, line, words, type Point } from './drawing';

/* Light and other things that travel in straight lines until they do not.
 *
 * Four views: a bench to shine a ray box on, the lens diagram everybody has to
 * draw, what filters and surfaces do to colour, and earthquake waves, which are
 * bent by the Earth for the same reason light is bent by glass.
 */

const FRAME: Record<RayView, Viewport> = {
  board: { xMin: -14, xMax: 14, yMin: -9, yMax: 9 },
  lens: { xMin: -32, xMax: 32, yMin: -14, yMax: 14 },
  colour: { xMin: -10.4, xMax: 9.4, yMin: -6.4, yMax: 5.4 },
  earth: { xMin: -13.2, xMax: 13.2, yMin: -12.6, yMax: 12 },
};

const CLOCK: Record<RayView, { seconds: number; speed: number }> = {
  board: { seconds: 10, speed: 1 },
  lens: { seconds: 10, speed: 1 },
  colour: { seconds: 10, speed: 1 },
  earth: { seconds: 1600, speed: 100 },
};

const RAD = Math.PI / 180;
const INCOMING = '#fbbf24';
const BENT = '#34d399';
const BACK = '#38bdf8';
const NORMAL = '#cbd5e1';

// ------------------------------------------------------------------ the bench

function drawOptic(o: Optic, selected: boolean, names: boolean): Layer[] {
  const rim = selected ? '#8b7cf6' : 'rgba(186,230,253,0.8)';
  const width = selected ? 2.4 : 1.4;
  const out: Layer[] = [];
  const points = outlinePoints(o).map((p): Point => [p.x, p.y]);
  const a = o.angle * RAD;
  switch (o.kind) {
    case 'box': {
      const w = Math.max(1.1, o.values.width / 2 + 0.5);
      const at = (u: number, v: number): Point => [o.x + u * Math.cos(a) - v * Math.sin(a), o.y + u * Math.sin(a) + v * Math.cos(a)];
      out.push(closed([at(-2.4, -w), at(0, -w), at(0, w), at(-2.4, w)], '#27303f', selected ? '#8b7cf6' : 'rgba(226,232,240,0.75)', width));
      out.push(disc(...at(-1.5, 0), 0.32, '#fde68a', '#fde68a'));
      break;
    }
    case 'mirror':
    case 'screen': {
      const back = o.kind === 'mirror' ? 0.42 : 0.3;
      out.push(line(points, selected ? '#8b7cf6' : o.kind === 'mirror' ? '#e2e8f0' : '#f8fafc', o.kind === 'mirror' ? 3 : 5));
      if (o.kind === 'mirror') {
        // Shaded behind, as a mirror is drawn.
        const n = Math.round(o.values.length / 0.6);
        for (let i = 0; i <= n; i++) {
          const u = -o.values.length / 2 + (i / n) * o.values.length;
          const v = o.values.rough >= 0.5 ? -0.16 : -0.04;
          const at = (p: number, q: number): Point => [o.x + p * Math.cos(a) - q * Math.sin(a), o.y + p * Math.sin(a) + q * Math.cos(a)];
          out.push(line([at(u, v), at(u - 0.3, v - back)], 'rgba(148,163,184,0.7)', 1.2));
        }
      }
      break;
    }
    default: {
      const deep = 0.1 + Math.min(0.35, 0.16 * (o.values.index - 1)) + Math.min(0.4, (o.values.absorbs ?? 0) / 120);
      out.push(closed(points, `rgba(125,211,252,${deep.toFixed(3)})`, rim, width));
    }
  }
  if (names && o.label) {
    const low = o.kind === 'box' ? o.y - Math.max(1.1, o.values.width / 2 + 0.5) - 0.8 : Math.min(...points.map((p) => p[1])) - 0.7;
    out.push(words(o.x - (o.kind === 'box' ? 1.2 * Math.cos(a) : 0), low, o.label, 'rgba(203,213,225,0.9)', 12));
  }
  return out;
}

/** One ray, faded as it weakens. */
function drawTrace(trace: RayTrace, colour: string, width: number, heads: boolean): Layer[] {
  const out: Layer[] = [];
  for (const l of trace.legs) {
    const alpha = Math.max(0.05, Math.min(1, ((l.strength + l.ending) / 2) ** 0.55));
    out.push({ ...line([[l.x0, l.y0], [l.x1, l.y1]], colour, width), alpha } as Layer);
    const long = Math.hypot(l.x1 - l.x0, l.y1 - l.y0);
    if (heads && long > 1.6) {
      const s = l.open ? 3 / long : 0.55;
      out.push({ ...headOn(l.x0 + s * (l.x1 - l.x0), l.y0 + s * (l.y1 - l.y0), (l.x1 - l.x0) / long, (l.y1 - l.y0) / long, 0.24, colour), alpha } as Layer);
    }
  }
  return out;
}

function drawBeam(optics: Optic[], box: Optic, partial: boolean): Layer[] {
  const out: Layer[] = [];
  const rays = raysFrom(box);
  const heads = rays.length <= 7;
  for (const r of rays) {
    if (box.values.white < 0.5) {
      out.push(...drawTrace(followRay(optics, r.from, r.way, box.values.wavelength, partial), spectral(box.values.wavelength), 2.2, heads));
      continue;
    }
    // White where every colour is still together, and separate colours after.
    const all = WHITE.map((nm) => followRay(optics, r.from, r.way, nm, partial));
    const first = all[0];
    const last = all[all.length - 1];
    const alike = all.every((t) => t.legs.length === first.legs.length);
    const together = first.legs.map((l, i) => {
      const m = last.legs[i];
      return alike && Math.hypot(l.x0 - m.x0, l.y0 - m.y0) < 0.03 && Math.hypot(l.x1 - m.x1, l.y1 - m.y1) < 0.05 * (l.open ? 0 : 1);
    });
    all.forEach((trace, k) => out.push(...drawTrace({ ...trace, legs: trace.legs.filter((_, i) => !together[i]) }, spectral(WHITE[k]), 1.8, false)));
    out.push(...drawTrace({ ...first, legs: first.legs.filter((_, i) => together[i]) }, '#f8fafc', 2.2, heads));
  }
  return out;
}

/** The normal and the angles from it, where a ray meets something. */
function drawAngles(m: Meeting, partial: boolean): Layer[] {
  const out: Layer[] = [];
  const through = m.refracted !== null;
  const reach = 2.6;
  out.push(line([[m.x - (through ? reach : 0.6) * m.nx, m.y - (through ? reach : 0.6) * m.ny], [m.x + reach * m.nx, m.y + reach * m.ny]], NORMAL, 1.3, true));
  const arc = (from: number, to: number, r: number, colour: string, label: string) => {
    let sweep = to - from;
    sweep -= 2 * Math.PI * Math.round(sweep / (2 * Math.PI));
    if (Math.abs(sweep) < 0.05) return;
    out.push(line(Array.from({ length: 17 }, (_, i): Point => [m.x + r * Math.cos(from + (i / 16) * sweep), m.y + r * Math.sin(from + (i / 16) * sweep)]), colour, 1.8));
    const middle = from + sweep / 2;
    // Further out for a small angle, or two labels land on one another.
    const far = r + 0.8 + Math.max(0, 0.8 - Math.abs(sweep)) * 1.9;
    out.push({ ...words(m.x + far * Math.cos(middle), m.y + far * Math.sin(middle), label, colour, 13, true), background: 'rgba(17,20,27,0.72)' } as Layer);
  };
  const up = Math.atan2(m.ny, m.nx);
  const down = Math.atan2(-m.ny, -m.nx);
  const say = (v: number) => `${v.toFixed(v < 10 ? 1 : 0)}°`;
  arc(up, Math.atan2(-m.incoming.y, -m.incoming.x), 1.45, INCOMING, say(m.incidence));
  if (m.reflected && (!through || partial)) arc(up, Math.atan2(m.reflected.y, m.reflected.x), 1.45, BACK, say(m.reflection));
  if (m.refracted) arc(down, Math.atan2(m.refracted.y, m.refracted.x), 1.45, BENT, say(m.refraction));
  return out;
}

function boardScene(cfg: RaysConfig, t: number): Layer[] {
  const layers: Layer[] = [];
  const boxes = cfg.optics.filter((o) => o.kind === 'box');
  for (const o of cfg.optics) if (o.kind !== 'box') layers.push(...drawOptic(o, o.id === cfg.selectedId, cfg.showNames));
  for (const box of boxes) {
    if (cfg.showFronts) {
      const apart = 0.9;
      for (const front of wavefronts(cfg.optics, box, apart, t * 1.2, 60)) {
        layers.push({ type: 'polyline', xs: front.map((p) => p.x), ys: front.map((p) => p.y), colour: '#f8fafc', width: 1.5, alpha: 0.75 });
      }
    }
    layers.push(...drawBeam(cfg.optics, box, cfg.showPartial));
  }
  // Glass and boxes again on top would hide the rays; only the boxes need to be.
  for (const box of boxes) layers.push(...drawOptic(box, box.id === cfg.selectedId, cfg.showNames));
  if (cfg.showAngles && boxes.length) {
    const [middle] = raysFrom({ ...boxes[0], values: { ...boxes[0].values, spread: 0 } }, 1);
    const nm = boxes[0].values.white >= 0.5 ? 589 : boxes[0].values.wavelength;
    const met = followRay(cfg.optics, middle.from, middle.way, nm, false).meetings;
    // Straight on, there is nothing to measure.
    met
      .filter((m) => m.incidence > 1.5)
      .slice(0, 3)
      .forEach((m) => layers.push(...drawAngles(m, cfg.showPartial)));
  }
  return layers;
}

function within(o: Optic, x: number, y: number, margin: number): boolean {
  if (o.kind === 'box') {
    const a = o.angle * RAD;
    const u = (x - o.x) * Math.cos(a) + (y - o.y) * Math.sin(a);
    const v = -(x - o.x) * Math.sin(a) + (y - o.y) * Math.cos(a);
    return u > -2.4 - margin && u < margin && Math.abs(v) < Math.max(1.1, o.values.width / 2 + 0.5) + margin;
  }
  if (o.kind === 'mirror' || o.kind === 'screen') {
    const [e] = outline({ ...o, values: { ...o.values, rough: 0 } });
    if (e.kind !== 'line') return false;
    const ex = e.b.x - e.a.x;
    const ey = e.b.y - e.a.y;
    const s = Math.max(0, Math.min(1, ((x - e.a.x) * ex + (y - e.a.y) * ey) / (ex * ex + ey * ey)));
    return Math.hypot(x - e.a.x - s * ex, y - e.a.y - s * ey) < 0.35 + margin;
  }
  // Inside the outline, by counting how often a line to the side crosses it.
  const points = outlinePoints(o);
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const p = points[i];
    const q = points[j];
    if (p.y > y !== q.y > y && x < ((q.x - p.x) * (y - p.y)) / (q.y - p.y) + p.x) inside = !inside;
  }
  return inside;
}

// ------------------------------------------------------------------ a lens

const THREE = ['#fbbf24', '#38bdf8', '#c084fc'];

const focalOf = (cfg: RaysConfig): number => (cfg.choices['lens.kind'] === 'concave' ? -1 : 1) * cfg.values['lens.focal'];

function lensScene(cfg: RaysConfig, view: Viewport): Layer[] {
  const f = focalOf(cfg);
  const u = cfg.values['lens.object'];
  const h = cfg.values['lens.height'];
  const image = lensImage(f, u);
  const layers: Layer[] = [];
  const wide = view.xMax - view.xMin;
  const tall = view.yMax - view.yMin;
  const unit = wide / 68;
  layers.push(line([[view.xMin, 0], [view.xMax, 0]], 'rgba(203,213,225,0.55)', 1.2));
  // The symbol: arrowheads out for a lens thick in the middle, in for a thin one.
  const top = Math.min(tall * 0.43, Math.max(h * 1.6, 9 * unit));
  const lens = '#7dd3fc';
  layers.push(line([[0, -top], [0, top]], lens, 2.6));
  const tip = 1.1 * unit;
  for (const s of [1, -1]) {
    const y = s * top;
    const back = f > 0 ? y - s * tip : y + s * tip;
    layers.push(line([[-tip, back], [0, y], [tip, back]], lens, 2.6));
  }
  for (const [x, name] of [[-Math.abs(f), 'F'], [Math.abs(f), 'F'], [-2 * Math.abs(f), '2F'], [2 * Math.abs(f), '2F']] as [number, string][]) {
    layers.push(disc(x, 0, 0.32 * unit, name === 'F' ? '#f8fafc' : '#64748b', '#f8fafc', 1), words(x, -1.5 * unit, name, '#cbd5e1', 13));
  }

  const reach = view.xMax + 4;
  for (const ray of principalRays(f, u, h, reach)) {
    const colour = THREE[ray.which];
    const points = ray.points.map((p): Point => [p.x, p.y]);
    layers.push({ ...line(points, colour, ray.dashed ? 1.5 : 2, ray.dashed), alpha: ray.dashed ? 0.8 : 1 } as Layer);
    if (!ray.dashed) {
      for (let i = 1; i < points.length; i++) {
        const [a, b] = [points[i - 1], points[i]];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const s = i === 1 ? 0.5 : Math.min(0.5, (7 * unit) / l);
        layers.push(headOn(a[0] + s * (b[0] - a[0]), a[1] + s * (b[1] - a[1]), (b[0] - a[0]) / l, (b[1] - a[1]) / l, 0.55 * unit, colour));
      }
    }
  }
  layers.push(arrow(-u, 0, 0, h, '#f8fafc', 4, 12), words(-u, -1.5 * unit, 'object', '#f8fafc', 13));
  if (!image.none) {
    const m = image.magnification * h;
    if (Math.abs(image.v) < 4 * wide) {
      layers.push({ ...arrow(image.v, 0, 0, m, '#34d399', 4, 12), alpha: image.real ? 1 : 0.75 } as Layer);
      layers.push({ ...words(image.v, m >= 0 ? -3.3 * unit : m - 1.4 * unit, image.real ? 'real image' : 'virtual image', '#34d399', 13), keepIn: true } as Layer);
    }
  }
  return layers;
}

// ------------------------------------------------------------------ colour

/** The colours named in a rainbow, and a wavelength in the middle of each. */
const BANDS: { name: string; nm: number }[] = [
  { name: 'red', nm: 660 },
  { name: 'orange', nm: 610 },
  { name: 'yellow', nm: 580 },
  { name: 'green', nm: 535 },
  { name: 'cyan', nm: 495 },
  { name: 'blue', nm: 460 },
  { name: 'violet', nm: 420 },
];

const paint = (tint: Tint): string => css(appearance(lightPath('white', 'white', 'white', tint).reflected));

const pathOf = (cfg: RaysConfig) => {
  const c = (key: string) => cfg.choices[`colour.${key}`] as Tint;
  return { path: lightPath(c('source'), c('first'), c('second'), c('surface')), first: c('first'), second: c('second'), surface: c('surface'), source: c('source') };
};

function colourScene(cfg: RaysConfig): Layer[] {
  const { path, first, second, surface, source } = pathOf(cfg);
  const layers: Layer[] = [];
  const gone = 0.04;
  const [lamp, one, two, wall] = [-7.4, -4.2, -0.9, 3.6];
  BANDS.forEach((b, i) => {
    const y = 2.4 - i * 0.62;
    const colour = spectral(b.nm);
    const run = (x0: number, x1: number, light: number[]) => {
      const s = strengthAt(light, b.nm);
      if (s < gone) return;
      const alpha = 0.25 + 0.75 * s;
      layers.push({ ...line([[x0, y], [x1, y]], colour, 3), alpha } as Layer);
      layers.push({ ...headOn((x0 + x1) / 2, y, 1, 0, 0.2, colour), alpha } as Layer);
    };
    run(lamp + 0.9, one, path.source);
    run(one, two, path.afterFirst);
    run(two, wall, path.afterSecond);
    const back = strengthAt(path.reflected, b.nm);
    if (back >= gone) {
      const alpha = 0.25 + 0.75 * back;
      const eye: Point = [-0.4 + i * 0.09, -4.35 - i * 0.05];
      const l = Math.hypot(eye[0] - wall, eye[1] - y);
      layers.push({ ...line([[wall, y], eye], colour, 2.4), alpha } as Layer);
      layers.push({ ...headOn(wall + 0.55 * (eye[0] - wall), y + 0.55 * (eye[1] - y), (eye[0] - wall) / l, (eye[1] - y) / l, 0.2, colour), alpha } as Layer);
    }
  });
  const shine = appearance(path.source);
  layers.push(disc(lamp, 0.55, 1, css(shine)), words(lamp, 2.05, 'light', '#cbd5e1', 13));
  const filter = (x: number, tint: Tint) => {
    if (tint === 'white') return;
    layers.push({ ...closed([[x - 0.22, -2], [x + 0.22, -2], [x + 0.22, 3], [x - 0.22, 3]], paint(tint)), alpha: 0.82 } as Layer, words(x, 3.5, `${tint} filter`, '#cbd5e1', 13));
  };
  filter(one, first);
  filter(two, second);
  // The surface itself, as it looks under this light, with its own name on it.
  const seen = appearance(path.reflected);
  layers.push(closed([[wall, -2.4], [wall + 1.4, -2.4], [wall + 1.4, 3.3], [wall, 3.3]], css(seen)));
  layers.push(words(wall + 0.7, 3.8, `${surface} surface`, '#cbd5e1', 13));
  // An eye.
  const eye: Point = [-1.35, -4.55];
  layers.push(closed(Array.from({ length: 25 }, (_, i): Point => {
    const a = (i / 24) * 2 * Math.PI;
    return [eye[0] + 1.05 * Math.cos(a), eye[1] + 0.52 * Math.sin(a) * (1 - 0.25 * Math.cos(a) ** 2)];
  }), '#f8fafc'), disc(eye[0] + 0.45, eye[1] + 0.05, 0.4, '#475569'), disc(eye[0] + 0.52, eye[1] + 0.06, 0.19, '#0b0f17'));
  layers.push(closed([[5.4, -5.4], [9, -5.4], [9, -3.6], [5.4, -3.6]], css(seen)), words(7.2, -3.1, `looks ${nameOf(seen)}`, '#f8fafc', 15, true));
  if (source !== 'white') layers.push(words(7.2, -5.9, `in white light: ${surface}`, '#94a3b8', 12));
  return layers;
}

// ------------------------------------------------------------------ the Earth

const P_COLOUR = '#38bdf8';
const S_COLOUR = '#fbbf24';
const R = 10;

const spot = (angle: number, radius: number): Point => [((R * radius) / EARTH) * Math.sin(angle), ((R * radius) / EARTH) * Math.cos(angle)];

function fan(kind: WaveKind, count: number): EarthRay[] {
  // Steeper rays are spread out further by the core, so more of them are sent.
  return Array.from({ length: count }, (_, i) => earthRay(kind, 88 * ((i + 0.35) / count) ** 0.85 + 1));
}

function earthScene(cfg: RaysConfig, t: number): Layer[] {
  const waves = cfg.choices['earth.waves'];
  const station = cfg.values['earth.station'];
  const layers: Layer[] = [];
  layers.push(disc(0, 0, R, '#5b3a2a', '#d6d3d1', 2.4), disc(0, 0, (R * CORE) / EARTH, '#b45309', 'rgba(254,215,170,0.8)', 1.4), disc(0, 0, (R * INNER_CORE) / EARTH, '#fcd34d', 'rgba(255,255,255,0.7)', 1.2));

  // ---- shadows, as bands round the outside
  const z = shadows();
  const band = (from: number, to: number, r: number, colour: string) => {
    for (const side of [1, -1]) {
      const n = 40;
      layers.push({ ...line(Array.from({ length: n + 1 }, (_, i): Point => {
        const a = side * (from + (i / n) * (to - from)) * RAD;
        return [r * Math.sin(a), r * Math.cos(a)];
      }), colour, 7), alpha: 0.75 } as Layer);
    }
  };
  if (cfg.showNames) {
    if (waves !== 'S') band(z.pFrom, z.pTo, R + 0.45, P_COLOUR);
    if (waves !== 'P') band(z.sFrom, 180, R + 0.95, S_COLOUR);
  }

  const count = Math.round(cfg.values['earth.rays']);
  const dots: Record<WaveKind, Point[]> = { P: [], S: [] };
  for (const kind of ['S', 'P'] as WaveKind[]) {
    if (waves !== 'both' && waves !== kind) continue;
    const colour = kind === 'P' ? P_COLOUR : S_COLOUR;
    for (const ray of fan(kind, count)) {
      const faint = ray.through === 'inner core';
      const until = ray.time.findIndex((v) => v > t);
      const here = alongRay(ray, t);
      for (const side of [1, -1]) {
        const points = ray.angle.map((a, i): Point => spot(side * a, ray.radius[i]));
        layers.push({ ...line(points, colour, 1), alpha: 0.16 } as Layer);
        const done = until < 0 ? points : points.slice(0, Math.max(1, until));
        if (here) {
          const p = spot(side * here.angle, here.radius);
          done.push(p);
          if (!faint) dots[kind].push(p);
        }
        if (done.length > 1) layers.push({ ...line(done, colour, faint ? 1.1 : 1.8), alpha: faint ? 0.4 : 0.95 } as Layer);
      }
    }
    if (dots[kind].length) layers.push({ type: 'points', xs: dots[kind].map((p) => p[0]), ys: dots[kind].map((p) => p[1]), colour, radius: 3 });
  }

  // ---- the earthquake and the seismometer
  layers.push(closed(Array.from({ length: 10 }, (_, i): Point => {
    const r = i % 2 ? 0.32 : 0.78;
    const a = (i / 10) * 2 * Math.PI + Math.PI / 2;
    return [r * Math.cos(a), R + r * Math.sin(a)];
  }), '#ef5b5b', '#fecaca'));
  const a = station * RAD;
  const at = (out: number, along: number): Point => [(R + out) * Math.sin(a) + along * Math.cos(a), (R + out) * Math.cos(a) - along * Math.sin(a)];
  layers.push(closed([at(0, 0), at(1.05, 0.55), at(1.05, -0.55)], '#34d399', '#d1fae5'));
  if (cfg.showNames) {
    const over = (x: number, y: number, text: string, colour: string, size = 12) => layers.push({ ...words(x, y, text, colour, size), background: 'rgba(17,20,27,0.7)', keepIn: true } as Layer);
    over(-2.2, 10.9, 'earthquake', '#fecaca');
    over(0, 7.4, 'mantle: solid', '#f5f5f4');
    over(0, 3.6, 'outer core: liquid', '#f5f5f4');
    over(0, 0, 'inner core: solid', '#f5f5f4');
    const mark = (degrees: number, r: number, text: string, colour: string) => over(-r * Math.sin(degrees * RAD), r * Math.cos(degrees * RAD), text, colour);
    if (waves !== 'S') mark((z.pFrom + z.pTo) / 2, 11.9, 'no P', P_COLOUR);
    if (waves !== 'P') over(0, -11.9, 'no S waves', S_COLOUR);
  }
  return layers;
}

const minutes = (seconds: number): string => `${Math.floor(seconds / 60)} min ${String(Math.round(seconds % 60)).padStart(2, '0')} s`;

// ------------------------------------------------------------------ surface

interface Reading {
  label: string;
  value: string;
}

export function RaysSurface({ tab }: { tab: TabState }) {
  const cfg = tab.rays;
  const t = tab.timeline.t;
  const setRays = useStore((s) => s.setRays);
  const setViewport = useStore((s) => s.setViewport);
  const fitViewport = useStore((s) => s.fitViewport);
  const commit = useStore((s) => s.commit);
  const plotRef = usePlot2DRef();
  const settingsShown = useSettingsShown();
  const holding = useRef<{ id: string; dx: number; dy: number; moved: boolean } | null>(null);
  const board = cfg.view === 'board';

  useEffect(() => {
    if (!board) fitViewport(FRAME[cfg.view]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cfg.view, tab.id]);
  useSquareScales(plotRef, tab.viewport, true, board ? 'derive-y' : 'contain');

  const moving = cfg.view === 'earth' || (board && cfg.showFronts) ? t : 0;
  const layers = useMemo((): Layer[] => {
    switch (cfg.view) {
      case 'board':
        return boardScene(cfg, moving);
      case 'lens':
        return lensScene(cfg, tab.viewport);
      case 'colour':
        return colourScene(cfg);
      default:
        return earthScene(cfg, moving);
    }
  }, [cfg, moving, tab.viewport]);

  const scene: PlotScene = {
    viewport: tab.viewport,
    layers,
    showGrid: (board || cfg.view === 'lens') && tab.showGrid,
    showMinorGrid: false,
    showAxes: false,
    ...(board || cfg.view === 'lens' ? { xLabel: 'centimetres' } : { ticksX: [], ticksY: [] }),
  };

  // ---- moving things about
  const onPointerDown = useCallback(
    (e: { x: number; y: number; button: number }): boolean => {
      if (e.button !== 0) return false;
      if (cfg.view === 'lens') {
        const u = cfg.values['lens.object'];
        if (Math.abs(e.x + u) > 2.2 || e.y < -2 || e.y > cfg.values['lens.height'] + 2) return false;
        holding.current = { id: 'object', dx: -u - e.x, dy: cfg.values['lens.height'] - e.y, moved: false };
        return true;
      }
      if (!board) return false;
      if (cfg.tool !== 'select' && OPTIC_BY_KIND.has(cfg.tool)) {
        const kind: OpticKind = cfg.tool;
        const id = uid('o');
        const count = cfg.optics.filter((o) => o.kind === kind).length;
        commit();
        setRays({
          optics: [...cfg.optics, { id, kind, x: Math.round(e.x * 2) / 2, y: Math.round(e.y * 2) / 2, angle: 0, label: `${OPTIC_BY_KIND.get(kind)?.name}${count ? ` ${count + 1}` : ''}`, values: opticValues(kind) }],
          selectedId: id,
          tool: 'select',
        });
        return true;
      }
      const found = [...cfg.optics].sort((a, b) => Number(b.kind === 'box') - Number(a.kind === 'box')).find((o) => within(o, e.x, e.y, 0.25));
      if ((found?.id ?? null) !== cfg.selectedId) setRays({ selectedId: found?.id ?? null });
      if (!found) return false;
      holding.current = { id: found.id, dx: found.x - e.x, dy: found.y - e.y, moved: false };
      return true;
    },
    [cfg, board, commit, setRays],
  );
  const onPointerMove = useCallback(
    (e: { x: number; y: number }) => {
      const held = holding.current;
      if (!held) return;
      if (!held.moved) {
        held.moved = true;
        commit();
      }
      const x = Math.round((e.x + held.dx) * 10) / 10;
      const y = Math.round((e.y + held.dy) * 10) / 10;
      if (held.id === 'object') {
        setRays({ values: { ...cfg.values, 'lens.object': Math.max(1, Math.min(60, Math.round(-x * 2) / 2)), 'lens.height': Math.max(0.5, Math.min(10, Math.round(y * 2) / 2)) } });
      } else {
        setRays({ optics: cfg.optics.map((o) => (o.id === held.id ? { ...o, x, y } : o)) });
      }
    },
    [cfg.values, cfg.optics, commit, setRays],
  );
  const onPointerUp = useCallback(() => {
    holding.current = null;
  }, []);

  const dials = cfg.dials.flatMap((dial): DialView[] => {
    if (board) {
      const found = opticDial(cfg.optics, dial.id);
      if (!found) return [];
      return [dialView(dial, found.spec, found.value, dial.id.endsWith('.incidence') ? undefined : found.optic.label)];
    }
    const [view, key] = dial.id.split('.');
    const spec = view === cfg.view ? RAY_VIEW_BY_ID.get(cfg.view)?.values.find((v) => v.key === key) : undefined;
    return spec ? [dialView(dial, spec, cfg.values[dial.id])] : [];
  });
  const turn = (id: string, value: number) => {
    commit();
    if (!board) return setRays({ values: { ...cfg.values, [id]: value } });
    const next = opticDial(cfg.optics, id)?.set(value);
    if (next) setRays({ optics: next });
    return undefined;
  };

  const box = board ? cfg.optics.find((o) => o.kind === 'box') : undefined;
  const met = box ? firstMeeting(cfg.optics, box) : null;
  const readings = readingsOf(cfg, met);
  const angles = met
    ? [
        { id: 'incidence', label: 'Angle of incidence', unit: '°', plain: true, colour: INCOMING },
        ...(cfg.showPartial || met.refracted === null ? [{ id: 'reflection', label: 'Angle of reflection', unit: '°', plain: true, colour: BACK }] : []),
        ...(OPTIC_BY_KIND.get(cfg.optics.find((o) => o.id === met.optic)?.kind ?? 'screen')?.values.some((v) => v.key === 'index')
          ? [{ id: 'refraction', label: 'Angle of refraction', unit: '°', plain: true, colour: BENT }]
          : []),
      ]
    : [];
  const span = cfg.view === 'earth' ? seismogram(cfg.values['earth.station'], tab.timeline.tMax, 1600, cfg.choices['earth.waves'] as 'both' | WaveKind) : null;
  const upTo = Math.max(2, Math.round((t / tab.timeline.tMax) * 1599) + 1);

  return (
    <SandboxLayout
      storageKey="rays"
      canvas={
        <div className="flex h-full w-full flex-col">
          {settingsShown && board && <Tools cfg={cfg} onTool={(tool) => setRays({ tool })} />}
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
          </div>
        </div>
      }
      instruments={
        !settingsShown && !readings.length && !dials.length && !cfg.showEquations && cfg.view !== 'colour' && !span ? null : (
          <>
            {cfg.view === 'colour' && <ColourChoices cfg={cfg} onChoose={(choices) => { commit(); setRays({ choices }); }} />}
            <Dials dials={dials} onChange={turn} />
            {readings.length > 0 && (
              <div className="border-b border-edge px-3 py-2.5">
                <StatList>
                  {readings.map((r) => (
                    <Stat key={r.label} label={r.label} value={r.value} />
                  ))}
                </StatList>
              </div>
            )}
            {met && cfg.showAngles && angles.length > 1 && (dials.length > 0 || settingsShown || cfg.taken.length > 0) && (
              <TakenReadings
                columns={angles}
                rows={cfg.taken}
                across={cfg.across}
                up={cfg.up}
                onAxes={(axes) => setRays({ ...(axes.across ? { across: axes.across } : {}), ...(axes.up ? { up: axes.up } : {}) })}
                onTake={() => {
                  commit();
                  const row = { incidence: met.incidence, reflection: met.reflection, refraction: met.refraction };
                  setRays({ taken: [...cfg.taken, Object.fromEntries(Object.entries(row).filter(([, v]) => Number.isFinite(v)))] });
                }}
                onRemove={(index) => {
                  commit();
                  setRays({ taken: cfg.taken.filter((_, i) => i !== index) });
                }}
                onClear={() => {
                  commit();
                  setRays({ taken: [] });
                }}
              />
            )}
            {cfg.view === 'colour' && <SpectrumChart cfg={cfg} />}
            {span && (
              <ProbePlot
                traces={[{ id: 'ground', label: `The ground at ${threeFigures(cfg.values['earth.station'])}°`, unit: 'movement', colour: '#34d399', xs: Float64Array.from({ length: upTo }, (_, i) => ((i / 1599) * tab.timeline.tMax) / 60), ys: span.slice(0, upTo) }]}
                xLabel="minutes since the earthquake"
                xRange={[0, tab.timeline.tMax / 60]}
                yRange={[-1, 1]}
                cursorTime={t / 60}
                height={210}
              />
            )}
            {cfg.showEquations && <AnalyticCard result={explain(cfg)} />}
          </>
        )
      }
    />
  );
}

function readingsOf(cfg: RaysConfig, met: Meeting | null): Reading[] {
  const degrees = (v: number) => `${v.toFixed(1)}°`;
  switch (cfg.view) {
    case 'board': {
      if (!met || !cfg.showAngles) return [];
      const into = met.n2 > met.n1;
      const out: Reading[] = [{ label: 'Angle of incidence', value: degrees(met.incidence) }];
      if (met.refracted === null || cfg.showPartial) out.push({ label: 'Angle of reflection', value: degrees(met.reflection) });
      if (met.refracted) {
        out.push({ label: 'Angle of refraction', value: degrees(met.refraction) });
        if (met.incidence > 0.5) out.push({ label: 'sin i ÷ sin r', value: threeFigures(Math.sin(met.incidence * RAD) / Math.sin(met.refraction * RAD)) });
        if (into) out.push({ label: 'Speed inside', value: `${threeFigures(299.792 / met.n2)} million m/s` });
        if (cfg.showPartial) out.push({ label: 'Reflected', value: `${threeFigures(100 * met.share)}%` });
      }
      if (met.n1 > met.n2) out.push({ label: 'Critical angle', value: `${degrees(Math.asin(met.n2 / met.n1) / RAD)}${met.total ? ': none gets out' : ''}` });
      return out;
    }
    case 'lens': {
      const image = lensImage(focalOf(cfg), cfg.values['lens.object']);
      if (image.none) return [{ label: 'Object at the focus', value: 'no image: the rays leave parallel' }];
      const size = Math.abs(image.magnification);
      return [
        { label: 'Image', value: `${image.real ? 'real' : 'virtual'}, ${image.magnification < 0 ? 'upside down' : 'upright'}, ${Math.abs(size - 1) < 0.005 ? 'the same size' : size > 1 ? 'magnified' : 'smaller'}` },
        { label: 'Distance from the lens', value: `${threeFigures(Math.abs(image.v))} cm, ${image.real ? 'on the far side' : 'on the object’s side'}` },
        { label: 'Height of the image', value: `${threeFigures(size * cfg.values['lens.height'])} cm` },
        { label: 'Magnification', value: threeFigures(size) },
      ];
    }
    case 'earth': {
      const d = cfg.values['earth.station'];
      const waves = cfg.choices['earth.waves'];
      const p = firstArrival('P', d);
      const s = firstArrival('S', d);
      return [
        { label: 'Seismometer is', value: `${threeFigures(d)}° round, ${Math.round((d * RAD * EARTH) / 100) * 100} km` },
        ...(waves === 'S' ? [] : [{ label: 'P waves arrive after', value: p === null ? 'never: in the shadow' : minutes(p) }]),
        ...(waves === 'P' ? [] : [{ label: 'S waves arrive after', value: s === null ? 'never: stopped by the core' : minutes(s) }]),
        ...(p !== null && s !== null && waves === 'both' ? [{ label: 'S comes later by', value: minutes(s - p) }] : []),
      ];
    }
    default:
      return [];
  }
}

function ColourChoices({ cfg, onChoose }: { cfg: RaysConfig; onChoose: (choices: Record<string, string>) => void }) {
  return (
    <div className="space-y-2 border-b border-edge px-3 py-2.5" data-testid="colour-choices">
      {RAY_VIEW_BY_ID.get('colour')!.choices.map((c) => {
        const id = `colour.${c.key}`;
        return (
          <div key={id} className="flex items-center justify-between gap-2">
            <span className="text-2xs text-ink-dim">{c.label}</span>
            <div className="flex gap-1">
              {c.options.map((o) => {
                const none = o.label === 'None';
                const on = cfg.choices[id] === o.value;
                return (
                  <button
                    key={o.value}
                    type="button"
                    title={`${c.label}: ${o.label.toLowerCase()}`}
                    aria-pressed={on}
                    onClick={() => onChoose({ ...cfg.choices, [id]: o.value })}
                    className={`h-5 w-5 rounded-full border text-[9px] leading-none ${on ? 'border-accent ring-2 ring-accent' : 'border-edge'}`}
                    style={{ background: none ? 'transparent' : paint(o.value as Tint) }}
                  >
                    {none ? '×' : ''}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function SpectrumChart({ cfg }: { cfg: RaysConfig }) {
  const { path, first, second } = pathOf(cfg);
  const xs = Float64Array.from(WAVELENGTHS);
  const trace = (id: string, label: string, colour: string, light: number[]) => ({ id, label, unit: 'strength', colour, xs, ys: Float64Array.from(light) });
  return (
    <ProbePlot
      traces={[
        trace('source', 'From the lamp', '#94a3b8', path.source),
        ...(first !== 'white' || second !== 'white' ? [trace('after', 'After the filters', '#fbbf24', path.afterSecond)] : []),
        trace('seen', 'Reaching the eye', '#34d399', path.reflected),
      ]}
      xLabel="wavelength (nm)"
      xRange={[390, 710]}
      yRange={[0, 1.05]}
      cursorTime={null}
      height={220}
    />
  );
}

function explain(cfg: RaysConfig): AnalyticResult {
  const plain = { quantities: [], overlay: null };
  switch (cfg.view) {
    case 'board':
      return {
        ...plain,
        title: 'At every surface',
        equations: [String.raw`\theta_{\text{reflected}} = \theta_{\text{incidence}}`, String.raw`n_1\sin\theta_1 = n_2\sin\theta_2`, String.raw`n = \frac{c}{v},\qquad \sin\theta_c = \frac{1}{n}`],
        caveat: 'Every ray is followed exactly, about the normal at the point where it lands. A little light is always reflected as well as refracted; turn that on to see it. Rays know nothing of diffraction, so gaps and edges here are perfectly sharp.',
      };
    case 'lens':
      return {
        ...plain,
        title: 'The lens equation',
        equations: [String.raw`\frac{1}{f} = \frac{1}{u} + \frac{1}{v}`, String.raw`\text{magnification} = \frac{\text{image height}}{\text{object height}} = \frac{v}{u}`],
        caveat: 'A thin lens, with all the bending done at its middle line. Real lenses are thick and curved, so rays near the edge miss a little: put a glass lens on the bench to see how much.',
      };
    case 'colour':
      return {
        ...plain,
        title: 'What is left',
        equations: [String.raw`\text{seen} = \text{light} \times \text{filters} \times \text{surface}`],
        caveat: 'Worked out for thirty-three wavelengths and then turned into a colour by the standard observer. Real paints and gels are messier than these and leak a little of everything, so a red thing in green light is usually very dark brown.',
      };
    default:
      return {
        ...plain,
        title: 'Rays in a round Earth',
        equations: [String.raw`\frac{r\sin i}{v} = \text{the same all along a ray}`],
        caveat: `Speeds are those of the standard average Earth. P waves miss a ring from ${Math.round(shadows().pFrom)}° to ${Math.round(shadows().pTo)}°; books give 104° to 140°, because real waves also creep a few degrees round the edge of the core. The faint rays through the inner core are how it was found.`,
      };
  }
}

function Tools({ cfg, onTool }: { cfg: RaysConfig; onTool: (tool: RaysConfig['tool']) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1 border-b border-edge bg-surface-0 px-2 py-1.5">
      {[{ kind: 'select' as const, name: 'Move' }, ...OPTIC_SPECS].map((tool) => (
        <button
          key={tool.kind}
          type="button"
          data-tool={tool.kind}
          onClick={() => onTool(tool.kind)}
          className={`rounded px-2 py-1 text-2xs transition ${cfg.tool === tool.kind ? 'bg-accent text-white' : 'text-ink-dim hover:bg-surface-2 hover:text-ink'}`}
        >
          {tool.name}
        </button>
      ))}
      <span className="ml-1 text-2xs text-ink-faint">{cfg.tool === 'select' ? 'Drag anything to move it.' : 'Click the bench to put one down.'}</span>
    </div>
  );
}

// ------------------------------------------------------------------ panel

export function RaysPanel({ tab }: { tab: TabState }) {
  const cfg = tab.rays;
  const setRays = useStore((s) => s.setRays);
  const patchActive = useStore((s) => s.patchActive);
  const fitViewport = useStore((s) => s.fitViewport);
  const commit = useStore((s) => s.commit);
  const board = cfg.view === 'board';
  const spec = RAY_VIEW_BY_ID.get(cfg.view)!;
  const selected = board ? cfg.optics.find((o) => o.id === cfg.selectedId) : undefined;
  const about = selected ? OPTIC_BY_KIND.get(selected.kind) : undefined;

  const edit = (patch: Partial<RaysConfig>) => {
    commit();
    setRays(patch);
  };
  const patch = (next: Partial<Optic>) => selected && edit({ optics: cfg.optics.map((o) => (o.id === selected.id ? { ...o, ...next } : o)) });
  const setDials = (dials: Dial[]) => edit({ dials });
  const glass = selected && 'index' in selected.values;

  return (
    <>
      <Collapsible title="Show">
        <Select
          value={cfg.view}
          options={RAY_VIEWS.map((v) => ({ value: v.view, label: v.name }))}
          onChange={(view) => {
            commit();
            setRays({ view: view as RayView, tool: 'select', selectedId: null, showNames: view === 'earth' });
            const { seconds, speed } = CLOCK[view as RayView];
            patchActive({ timeline: { ...tab.timeline, t: 0, playing: false, tMax: seconds, speed } });
            fitViewport(FRAME[view as RayView]);
          }}
        />
        <Callout>{spec.blurb}</Callout>
        {cfg.view !== 'colour' &&
          spec.choices.map((c) => {
            const id = `${cfg.view}.${c.key}`;
            return (
              <Field key={id} label={c.label}>
                <SegmentedControl value={cfg.choices[id]} options={c.options} onChange={(value) => edit({ choices: { ...cfg.choices, [id]: value } })} />
              </Field>
            );
          })}
      </Collapsible>

      {board && (
        <Collapsible key={selected?.id ?? 'none'} title={selected ? selected.label || about?.name || 'Piece' : 'Nothing selected'} defaultOpen={!!selected}>
          {!selected && <p className="text-2xs leading-relaxed text-ink-faint">Pick something from the row above the bench and click to put it down. Click it again to change it here.</p>}
          {selected && about && (
            <>
              <Callout>{about.blurb}</Callout>
              <Field label="Name">
                <TextField value={selected.label} onChange={(label) => patch({ label })} />
              </Field>
              {glass && (
                <Field label="Made of">
                  <Select
                    value={String(MEDIA.find((m) => Math.abs(m.index - selected.values.index) < 1e-6)?.index ?? '')}
                    onChange={(index) => index && patch({ values: { ...selected.values, index: Number(index) } })}
                    options={[
                      ...(MEDIA.some((m) => Math.abs(m.index - selected.values.index) < 1e-6) ? [] : [{ value: '', label: 'Something else' }]),
                      ...MEDIA.map((m) => ({ value: String(m.index), label: m.name })),
                    ]}
                  />
                </Field>
              )}
              <SettingFields
                specs={about.values.filter((v) => !(v.key === 'wavelength' && selected.values.white >= 0.5))}
                idOf={(v) => `${selected.id}.${v.key}`}
                valueOf={(v) => selected.values[v.key] ?? v.default}
                onChange={(v, value) => patch({ values: { ...selected.values, [v.key]: value } })}
                dials={cfg.dials}
                onDials={setDials}
              />
              {selected.kind === 'box' && (
                <SettingFields
                  specs={[opticDial(cfg.optics, `${selected.id}.incidence`)!.spec]}
                  idOf={() => `${selected.id}.incidence`}
                  valueOf={() => opticDial(cfg.optics, `${selected.id}.incidence`)!.value}
                  onChange={(_, value) => {
                    const next = opticDial(cfg.optics, `${selected.id}.incidence`)?.set(value);
                    if (next) edit({ optics: next });
                  }}
                  dials={cfg.dials}
                  onDials={setDials}
                />
              )}
              <Row>
                <div className="flex-1">
                  <Field label="Across (cm)">
                    <NumberField value={selected.x} step={0.5} onChange={(x) => patch({ x })} />
                  </Field>
                </div>
                <div className="flex-1">
                  <Field label="Up (cm)">
                    <NumberField value={selected.y} step={0.5} onChange={(y) => patch({ y })} />
                  </Field>
                </div>
              </Row>
              <Field label={selected.kind === 'box' ? `Shines at ${Math.round(selected.angle)}°` : `Turned by ${Math.round(selected.angle)}°`}>
                <Slider value={selected.angle} min={-180} max={180} step={1} onChange={(angle) => patch({ angle })} />
              </Field>
              <Button onClick={() => edit({ optics: cfg.optics.filter((o) => o.id !== selected.id), selectedId: null })}>
                <IconTrash /> Remove
              </Button>
            </>
          )}
        </Collapsible>
      )}

      {spec.values.length > 0 && (
        <Collapsible title="Settings">
          <SettingFields
            specs={spec.values}
            idOf={(v) => `${cfg.view}.${v.key}`}
            valueOf={(v) => cfg.values[`${cfg.view}.${v.key}`]}
            onChange={(v, value) => edit({ values: { ...cfg.values, [`${cfg.view}.${v.key}`]: value } })}
            dials={cfg.dials}
            onDials={setDials}
          />
        </Collapsible>
      )}

      <Collapsible title="Display">
        {board && (
          <>
            <Toggle label="Normals and angles" hint="For the middle ray of the first box, at the first three surfaces it meets." checked={cfg.showAngles} onChange={(showAngles) => setRays({ showAngles })} />
            <Toggle label="Weaker rays too" hint="Some light is reflected at every surface, and drawn fainter the less there is." checked={cfg.showPartial} onChange={(showPartial) => setRays({ showPartial })} />
            <Toggle label="Wavefronts" hint="Crests of the wave, moving when you press play. They close up in glass, where it is slower." checked={cfg.showFronts} onChange={(showFronts) => setRays({ showFronts })} />
          </>
        )}
        {(board || cfg.view === 'earth') && <Toggle label="Names" checked={cfg.showNames} onChange={(showNames) => setRays({ showNames })} />}
        <Toggle label="Governing equations" checked={cfg.showEquations} onChange={(showEquations) => setRays({ showEquations })} />
      </Collapsible>

      {board && <ViewPanel tab={tab} />}
    </>
  );
}

// ------------------------------------------------------------------ export

export function raysCsv(tab: TabState): string | null {
  const cfg = tab.rays;
  if (cfg.view === 'board') {
    if (!cfg.taken.length) return null;
    const keys = ['incidence', 'reflection', 'refraction'];
    return toCsv(keys.map((k) => `${k} (deg)`), cfg.taken.map((row) => keys.map((k) => row[k] ?? '')));
  }
  if (cfg.view === 'lens') {
    const f = focalOf(cfg);
    return toCsv(
      ['object distance (cm)', 'image distance (cm)', 'magnification'],
      Array.from({ length: 60 }, (_, i) => i + 1).filter((u) => !lensImage(f, u).none).map((u) => {
        const image = lensImage(f, u);
        return [u, image.v, image.magnification];
      }),
    );
  }
  if (cfg.view === 'colour') {
    const { path } = pathOf(cfg);
    return toCsv(['wavelength (nm)', 'lamp', 'after filters', 'seen'], WAVELENGTHS.map((nm, i) => [nm, path.source[i], path.afterSecond[i], path.reflected[i]]));
  }
  return toCsv(
    ['distance (deg)', 'P (s)', 'S (s)'],
    Array.from({ length: 36 }, (_, i) => 5 * (i + 1)).map((d) => [d, firstArrival('P', d) ?? '', firstArrival('S', d) ?? '']),
  );
}
