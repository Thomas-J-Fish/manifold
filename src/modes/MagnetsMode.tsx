import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../core/store';
import { uid } from '../core/defaults';
import type { Dial, MagnetsConfig, TabState, Viewport } from '../core/types';
import { alongLine, contourLines, sampleGrid } from '../core/math/contours';
import {
  fieldAt,
  forceOn,
  halfSize,
  layOut,
  PIECE_BY_KIND,
  PIECE_SPECS,
  pieceDial,
  pieceValues,
  potentialAt,
  slideStep,
  slideTo,
  slidPieces,
  startSliding,
  type Board,
  type Piece,
  type PieceKind,
} from '../core/physics/magnets';
import {
  BREAKDOWN,
  CHARGE_BY_KIND,
  CHARGE_SPECS,
  chargeDial,
  chargeValues,
  COULOMB,
  domeAt,
  domeFrom,
  domeImages,
  driftedPieces,
  driftStep,
  driftTo,
  electricField,
  electricForce,
  electricLines,
  electricPotential,
  ELECTRON_CHARGE,
  electronsMoved,
  fieldPerVolt,
  HANGING_RADIUS,
  hangingForce,
  hangingFrom,
  radiusOf,
  ROD_FULL,
  startDrifting,
  STATIC_SETTINGS,
  swingBalls,
  type ChargeKind,
  type ChargePiece,
  type StaticView,
} from '../core/physics/charges';
import type { AnalyticResult } from '../core/physics/analytic';
import { Plot2D } from '../components/plot/Plot2D';
import { usePlot2DRef } from '../components/shell/PlotContext';
import { useSettingsShown } from '../components/shell/SettingsContext';
import { AnalyticCard } from '../components/sandbox/AnalyticCard';
import { Dials, type DialView } from '../components/sandbox/Dials';
import { SandboxLayout } from '../components/sandbox/SandboxLayout';
import { dialView, SettingFields } from '../components/sandbox/SettingFields';
import { useSquareScales } from '../components/sandbox/useSquareScales';
import { ViewPanel } from '../components/panels/ViewPanel';
import { Button, Callout, Collapsible, Field, NumberField, Row, Select, Slider, Stat, StatList, TextField, Toggle } from '../components/ui/controls';
import { IconTrash } from '../components/ui/Icons';
import type { Layer, PlotScene } from '../plot/scene';
import { toCsv } from '../core/serialize';
import { written } from './circuitUnits';
import { arrow, CHARGED, closed, disc, drawCharge, drawPiece, FIELD, headOn, line, marks, PUSH, words } from './magnetDrawing';

/* Magnets and charges.
 *
 * Two boards to build on, one for magnets and one for charges, and three set
 * pieces about static electricity. On either board everything drawn between the
 * pieces is worked out from them: the lines, the arrows on them, which end of a
 * lump of iron has become a north pole, and how hard each piece is pushed.
 */

type View = MagnetsConfig['view'];

const VIEWS: { value: View; label: string }[] = [
  { value: 'magnets', label: 'Magnets, coils and wires' },
  { value: 'charges', label: 'Electric charges' },
  { value: 'rubbing', label: 'Rubbing a rod' },
  { value: 'hanging', label: 'Two charged balls' },
  { value: 'spark', label: 'A dome that sparks' },
];

/** How long each is worth watching, and how fast. */
const CLOCK: Record<View, { seconds: number; speed: number }> = {
  magnets: { seconds: 1, speed: 0.2 },
  charges: { seconds: 2, speed: 0.5 },
  rubbing: { seconds: 12, speed: 1 },
  hanging: { seconds: 6, speed: 1 },
  spark: { seconds: 6, speed: 1 },
};

const FRAME: Record<View, Viewport> = {
  magnets: { xMin: -12, xMax: 12, yMin: -7.5, yMax: 7.5 },
  charges: { xMin: -12, xMax: 12, yMin: -7.5, yMax: 7.5 },
  rubbing: { xMin: -6.2, xMax: 6.2, yMin: -3, yMax: 4 },
  hanging: { xMin: -16, xMax: 16, yMin: -24, yMax: 4 },
  spark: { xMin: -20, xMax: 34, yMin: -26, yMax: 20 },
};

const isBoard = (view: View): view is 'magnets' | 'charges' => view === 'magnets' || view === 'charges';

// ------------------------------------------------------------------ field lines

/** A grid of the vector potential, covering what is on screen. */
function potentialGrid(board: Board, view: Viewport) {
  const wide = view.xMax - view.xMin;
  const high = view.yMax - view.yMin;
  // Iron is dozens of sheets of current where a magnet is two.
  const nx = board.sheets.reduce((n, list) => n + list.length, 0) > 60 ? 150 : 230;
  const ny = Math.max(30, Math.min(nx, Math.round((nx * high) / wide)));
  return sampleGrid((x, y) => potentialAt(board, x / 100, y / 100), view, nx, ny);
}

/** The flux between lines that puts about `lines` of them across what is shown. */
function spacingFor(values: Float64Array, lines: number): number {
  let low = Infinity;
  let high = -Infinity;
  for (const v of values) {
    if (v < low) low = v;
    if (v > high) high = v;
  }
  return (high - low) / lines;
}

export function lineSpacing(cfg: MagnetsConfig, view: Viewport): number {
  return spacingFor(potentialGrid(layOut(cfg.pieces), view).values, cfg.lines);
}

function magneticLines(board: Board, view: Viewport, cfg: MagnetsConfig): Layer[] {
  const grid = potentialGrid(board, view);
  const spacing = cfg.lineScale ?? spacingFor(grid.values, cfg.lines);
  if (!(spacing > 1e-13)) return [];
  let low = Infinity;
  let high = -Infinity;
  for (const v of grid.values) {
    low = Math.min(low, v);
    high = Math.max(high, v);
  }
  const first = Math.ceil(low / spacing - 0.5);
  const last = Math.floor(high / spacing - 0.5);
  const every = Math.max(1, Math.ceil((last - first + 1) / 140));
  const wide = view.xMax - view.xMin;
  const solid = board.pieces.filter((p) => p.kind !== 'compass' && (p.kind !== 'coil' || p.values.core >= 0.5));
  const hidden = (x: number, y: number) => solid.some((p) => within(p, x, y, 0));
  const out: Layer[] = [];
  const heads: Layer[] = [];
  for (let k = first; k <= last; k += every) {
    for (const path of contourLines(grid, (k + 0.5) * spacing)) {
      out.push({ type: 'polyline', xs: path.xs, ys: path.ys, colour: FIELD, width: 1.3, alpha: 0.8 });
      for (const m of alongLine(path, wide / 5)) {
        if (hidden(m.x, m.y)) continue;
        const b = fieldAt(board, m.x / 100, m.y / 100);
        const way = b.x * m.ux + b.y * m.uy >= 0 ? 1 : -1;
        heads.push(headOn(m.x, m.y, way * m.ux, way * m.uy, wide / 150, FIELD));
      }
    }
  }
  return [...out, ...heads];
}

/** A square grid of little arrows, all one length: which way, not how strong. */
function arrowGrid(view: Viewport, field: (x: number, y: number) => { x: number; y: number }, hidden: (x: number, y: number) => boolean): Layer[] {
  const wide = view.xMax - view.xMin;
  const step = wide / 26;
  const arrows: { x: number; y: number; dx: number; dy: number; speed: number }[] = [];
  for (let x = Math.ceil(view.xMin / step) * step; x < view.xMax; x += step) {
    for (let y = Math.ceil(view.yMin / step) * step; y < view.yMax; y += step) {
      if (hidden(x, y)) continue;
      const f = field(x / 100, y / 100);
      const size = Math.hypot(f.x, f.y);
      if (size > 0) arrows.push({ x, y, dx: (0.62 * step * f.x) / size, dy: (0.62 * step * f.y) / size, speed: 1 });
    }
  }
  return [{ type: 'arrows', arrows, colour: 'rgba(203,213,225,0.55)', width: 1.1, headSize: 4 }];
}

function within(p: { x: number; y: number; angle: number; kind: string } & Piece, x: number, y: number, margin: number): boolean {
  const { l, w } = halfSize(p);
  const a = (p.angle * Math.PI) / 180;
  const rx = x - p.x;
  const ry = y - p.y;
  if (p.kind === 'earth' || p.kind === 'wire' || p.kind === 'compass') return Math.hypot(rx, ry) <= Math.max(0.4, 100 * l) + margin;
  const u = rx * Math.cos(a) + ry * Math.sin(a);
  const v = -rx * Math.sin(a) + ry * Math.cos(a);
  return Math.abs(u) <= 100 * l + margin && Math.abs(v) <= 100 * w + margin;
}

const near = (p: ChargePiece, x: number, y: number, margin: number): boolean => {
  const r = 100 * radiusOf(p);
  if (p.kind !== 'plate') return Math.hypot(x - p.x, y - p.y) <= Math.max(0.4, r) + margin;
  const a = (p.angle * Math.PI) / 180;
  const u = (x - p.x) * Math.cos(a) + (y - p.y) * Math.sin(a);
  const v = -(x - p.x) * Math.sin(a) + (y - p.y) * Math.cos(a);
  return Math.abs(u) <= r + margin && Math.abs(v) <= 0.2 + margin;
};

/** Pushes, all on one scale, the largest of them this many centimetres long.
 * `above` lifts one clear of a piece with letters on it; `label` says how far
 * over its start to write the size, instead of past its tip. */
function pushes(list: { x: number; y: number; fx: number; fy: number; above?: number; label?: number }[], longest: number): Layer[] {
  const most = Math.max(0, ...list.map((f) => Math.hypot(f.fx, f.fy)));
  if (most < 1e-7) return [];
  return list.flatMap((f): Layer[] => {
    const size = Math.hypot(f.fx, f.fy);
    if (size < most * 0.01) return [];
    const dx = (longest * f.fx) / most;
    const dy = (longest * f.fy) / most;
    const long = Math.hypot(dx, dy);
    if (f.above) {
      return [
        arrow(f.x, f.y + f.above, dx, dy, PUSH, 3, 11),
        { ...words(f.x + dx / 2, f.y + f.above + Math.max(0, dy) + longest * 0.24, written(size, { unit: 'N' }), PUSH, 12), background: 'rgba(17,20,27,0.8)' } as Layer,
      ];
    }
    if (f.label) {
      return [arrow(f.x, f.y, dx, dy, PUSH, 3, 11), { ...words(f.x, f.y + f.label, written(size, { unit: 'N' }), PUSH, 12), background: 'rgba(17,20,27,0.8)' } as Layer];
    }
    return [
      arrow(f.x, f.y, dx, dy, PUSH, 3, 11),
      { ...words(f.x + dx + (0.9 * dx) / long, f.y + dy + (0.55 * dy) / long + (Math.abs(dy) < 0.3 * long ? 0.55 : 0), written(size, { unit: 'N' }), PUSH, 11), background: 'rgba(17,20,27,0.8)' } as Layer,
    ];
  });
}

// ------------------------------------------------------------------ the boards

function magnetsScene(tab: TabState, pieces: Piece[], board: Board): Layer[] {
  const cfg = tab.magnets;
  const view = tab.viewport;
  const layers: Layer[] = [];
  if (cfg.showLines) layers.push(...magneticLines(board, view, cfg));
  if (cfg.showArrows) {
    layers.push(...arrowGrid(view, (x, y) => fieldAt(board, x, y), (x, y) => pieces.some((p) => p.kind !== 'coil' && within(p, x, y, 0.2))));
  }
  if (cfg.marks.length) {
    layers.push({ type: 'points', xs: cfg.marks.map((m) => m.x), ys: cfg.marks.map((m) => m.y), colour: '#f8fafc', radius: 2.6 });
  }
  // Compasses last, since they are the things that get put on top of others.
  const order = [...pieces].sort((a, b) => Number(a.kind === 'compass') - Number(b.kind === 'compass'));
  for (const p of order) {
    const here = p.kind === 'compass' || p.kind === 'iron' ? fieldAt(board, p.x / 100, p.y / 100) : null;
    const a = (p.angle * Math.PI) / 180;
    const inside = p.kind === 'iron' && here ? here.x * Math.cos(a) + here.y * Math.sin(a) : 0;
    layers.push(...drawPiece(p, p.id === cfg.selectedId, cfg.showNames, here, inside));
  }
  if (cfg.showForces) {
    layers.push(
      ...pushes(
        pieces.flatMap((p, i) => {
          if (p.kind === 'compass' || p.kind === 'earth') return [];
          const f = forceOn(board, i);
          const { l, w } = halfSize(p);
          const a = (p.angle * Math.PI) / 180;
          const top = 100 * (l * Math.abs(Math.sin(a)) + w * Math.abs(Math.cos(a)));
          return [{ x: p.x, y: p.y, fx: f.x, fy: f.y, above: top + (view.xMax - view.xMin) / 45 }];
        }),
        (view.xMax - view.xMin) / 9,
      ),
    );
  }
  return layers;
}

function chargesScene(tab: TabState, pieces: ChargePiece[]): Layer[] {
  const cfg = tab.magnets;
  const view = tab.viewport;
  const wide = view.xMax - view.xMin;
  const layers: Layer[] = [];
  const inside = (x: number, y: number) => pieces.some((p) => near(p, x, y, 0));
  if (cfg.showPotential) layers.push(...equipotentials(pieces, view));
  if (cfg.showLines) {
    const metres = { xMin: view.xMin / 100, xMax: view.xMax / 100, yMin: view.yMin / 100, yMax: view.yMax / 100 };
    for (const path of electricLines(pieces, metres, cfg.lines)) {
      const xs = Float64Array.from(path.xs, (v) => v * 100);
      const ys = Float64Array.from(path.ys, (v) => v * 100);
      layers.push({ type: 'polyline', xs, ys, colour: FIELD, width: 1.3, alpha: 0.85 });
      for (const m of alongLine({ xs, ys, closed: false }, wide / 5)) if (!inside(m.x, m.y)) layers.push(headOn(m.x, m.y, m.ux, m.uy, wide / 150, FIELD));
    }
  }
  if (cfg.showArrows) layers.push(...arrowGrid(view, (x, y) => electricField(pieces, x, y), inside));
  for (const p of pieces) layers.push(...drawCharge(p, p.id === cfg.selectedId, cfg.showNames));
  if (cfg.showForces) {
    // A test charge is pushed far less than the charges are, so it has a scale of its own.
    for (const some of [pieces.filter((p) => p.kind !== 'probe'), pieces.filter((p) => p.kind === 'probe')]) {
      layers.push(
        ...pushes(
          some.map((p) => {
            const f = electricForce(pieces, p);
            // A test charge has room past the tip of its arrow; two charges may not.
            return { x: p.x, y: p.y, fx: f.x, fy: f.y, ...(p.kind === 'probe' ? {} : { label: 100 * (p.kind === 'plate' ? 0.004 : radiusOf(p)) + wide / 34 }) };
          }),
          wide / 9,
        ),
      );
    }
  }
  return layers;
}

/** Lines of equal voltage, the same number of volts from each to the next. */
function equipotentials(pieces: ChargePiece[], view: Viewport): Layer[] {
  const grid = sampleGrid((x, y) => electricPotential(pieces, x / 100, y / 100), view, 140, 90);
  const most = Math.max(...pieces.filter((p) => p.kind !== 'probe').map((p) => Math.abs(electricPotential(pieces, p.x / 100, p.y / 100))), 0);
  if (!(most > 0)) return [];
  const rough = most / 8;
  const tens = 10 ** Math.floor(Math.log10(rough));
  const step = tens * ([1, 2, 5, 10].find((k) => k * tens >= rough) ?? 10);
  const out: Layer[] = [];
  for (let k = -12; k <= 12; k++) {
    const paths = contourLines(grid, k * step);
    for (const path of paths) out.push({ type: 'polyline', xs: path.xs, ys: path.ys, colour: '#34d399', width: 1.1, alpha: 0.6, style: 'dashed' });
    const longest = paths.sort((a, b) => b.xs.length - a.xs.length)[0];
    if (longest && longest.xs.length > 12) {
      // At the top of the loop, or the end of an open line.
      let top = 0;
      for (let i = 0; i < longest.ys.length; i++) if (longest.ys[i] > longest.ys[top]) top = i;
      out.push({ ...words(longest.xs[top], longest.ys[top], written(k * step, { unit: 'V' }), '#6ee7b7', 10), background: 'rgba(17,20,27,0.85)', keepIn: true } as Layer);
    }
  }
  return out;
}

// ------------------------------------------------------------------ rubbing a rod

function rubbingScene(cfg: MagnetsConfig, t: number): Layer[] {
  const strokes = cfg.values['rubbing.rate'] * t;
  const moved = electronsMoved(strokes);
  const polythene = cfg.rod === 'polythene';
  const slide = 1.9 * Math.sin(2 * Math.PI * strokes);
  const layers: Layer[] = [];
  const cloth: [number, number][] = [
    [-3.1, 0.02], [-3.4, 1.3], [-2.9, 2.55], [-1.5, 2.35], [0.1, 2.75], [1.6, 2.4], [2.9, 2.6], [3.4, 1.4], [3.1, 0.02],
  ];
  layers.push(closed([[-5.6, -1.6], [5.6, -1.6], [5.6, 0], [-5.6, 0]], polythene ? '#3f4a63' : 'rgba(148,163,184,0.35)'));
  layers.push(closed(cloth.map(([x, y]): [number, number] => [x + slide, y]), '#5b4a3a'));

  /* Every body starts with as many electrons as protons, drawn in pairs. Ten
   * electrons can change places, and each stands for a tenth of what a full rod
   * carries. The protons never move. */
  const total = (10 * moved) / ROD_FULL;
  const whole = Math.floor(total);
  const part = total - whole;
  type Place = [number, number];
  const ten = (f: (i: number) => Place): Place[] => Array.from({ length: 10 }, (_, i) => f(i));
  const rod = { plus: ten((i) => [-5.15 + i * 1.09, -1.15]), minus: ten((i) => [-4.8 + i * 1.09, -1.15]), extra: ten((i) => [-4.95 + i * 1.09, -0.45]) };
  const rag = {
    plus: ten((i) => [-2.6 + (i % 5) * 1.12 + slide, i < 5 ? 1.95 : 1.3]),
    minus: ten((i) => [-2.25 + (i % 5) * 1.12 + slide, i < 5 ? 1.95 : 1.3]),
    extra: ten((i) => [-2.7 + i * 0.6 + slide, 0.55]),
  };
  const [giver, taker] = polythene ? [rag, rod] : [rod, rag];
  const leaving = whole < 10 && part > 0.02;
  layers.push(...marks([...rod.plus, ...rag.plus], '+', 15), ...marks(taker.minus, '−', 15));
  layers.push(...marks(giver.minus.slice(Math.min(10, whole + (leaving ? 1 : 0))), '−', 15), ...marks(taker.extra.slice(0, whole), '−', 15));
  if (leaving) {
    const [ax, ay] = giver.minus[whole];
    const [bx, by] = taker.extra[whole];
    const s = part * part * (3 - 2 * part);
    const here: Place = [ax + s * (bx - ax), ay + s * (by - ay)];
    layers.push(disc(...here, 0.24, '#0f1420', CHARGED.minus, 1.6), ...marks([here], '−', 15));
  }
  const sign = (q: number) => (q > 0.05 ? 'positive' : q < -0.05 ? 'negative' : 'neutral');
  const rodCharge = ((polythene ? -1 : 1) * total) / 10;
  layers.push(words(0, -2.1, `${polythene ? 'Polythene' : 'Acetate'} rod: ${sign(rodCharge)}`, '#e2e8f0', 13, true));
  layers.push(words(slide, 3.2, `Cloth: ${sign(-rodCharge)}`, '#e2e8f0', 13, true));
  return layers;
}

// ------------------------------------------------------------------ two balls

function hangingScene(cfg: MagnetsConfig, a: number, b: number): Layer[] {
  const h = hangingFrom(cfg.values);
  const l = h.thread;
  const from = { a: -h.apart / 2, b: h.apart / 2 };
  const balls = [
    { x: from.a - l * Math.sin(a), y: -l * Math.cos(a), top: from.a, q: h.left, swing: a, side: -1 },
    { x: from.b + l * Math.sin(b), y: -l * Math.cos(b), top: from.b, q: h.right, swing: b, side: 1 },
  ];
  const reach = l / 6;
  const layers: Layer[] = [line([[-h.apart / 2 - l / 3, 0], [h.apart / 2 + l / 3, 0]], '#cbd5e1', 4)];
  const force = hangingForce(h, a, b);
  const weight = (h.mass / 1000) * 9.81;
  const scale = (1.5 * reach) / Math.max(weight, Math.abs(force));
  const gap = Math.hypot(balls[1].x - balls[0].x, balls[1].y - balls[0].y) || 1;
  const ux = (balls[1].x - balls[0].x) / gap;
  const uy = (balls[1].y - balls[0].y) / gap;
  for (const ball of balls) {
    layers.push(line([[ball.top, 0], [ball.top, -l * 1.02]], 'rgba(148,163,184,0.35)', 1, true));
    layers.push(line([[ball.top, 0], [ball.x, ball.y]], '#cbd5e1', 1.4));
  }
  for (const ball of balls) {
    const r = Math.max(100 * HANGING_RADIUS, l / 28);
    const colour = ball.q > 0 ? CHARGED.plus : ball.q < 0 ? CHARGED.minus : CHARGED.none;
    layers.push(disc(ball.x, ball.y, r, colour));
    if (ball.q !== 0) layers.push(words(ball.x, ball.y, ball.q > 0 ? '+' : '−', '#ffffff', 16, true));
    if (cfg.showForces) {
      const f = force * scale * ball.side;
      if (Math.abs(f) > 0.05 * reach) {
        layers.push(arrow(ball.x, ball.y, f * ux, f * uy, PUSH, 3, 11));
        layers.push(words(ball.x + f * ux + 0.25 * reach * Math.sign(f) * ux, ball.y + f * uy + 0.42 * reach, written(Math.abs(force), { unit: 'N' }), PUSH, 11));
      }
      layers.push(arrow(ball.x, ball.y, 0, -weight * scale, '#a78bfa', 3, 11), words(ball.x, ball.y - weight * scale - 0.4 * reach, 'weight', '#a78bfa', 11));
      const tension = Math.hypot(weight, force) * scale;
      const up = Math.hypot(ball.top - ball.x, ball.y) || 1;
      layers.push(arrow(ball.x, ball.y, (tension * (ball.top - ball.x)) / up, (tension * -ball.y) / up, '#38bdf8', 3, 11));
    }
    if (Math.abs(ball.swing) > 0.01) {
      layers.push(words(ball.top + ball.side * 0.42 * reach * Math.sign(ball.swing), -1.35 * reach, `${((Math.abs(ball.swing) * 180) / Math.PI).toFixed(0)}°`, '#e2e8f0', 12));
    }
  }
  return layers;
}

// ------------------------------------------------------------------ a dome

/** The shape of the field round the dome, which only its size and the gap can
 * change: charging it up makes every part of it stronger alike. */
function domeLines(cfg: MagnetsConfig): Float64Array[][] {
  const d = domeFrom(cfg.values);
  const { images } = domeImages(d);
  const R = d.dome / 100;
  const far = R + d.gap / 100 + (2 * d.ball) / 100;
  const field = (x: number, y: number) => {
    let ex = 0;
    let ey = 0;
    for (const i of images) {
      const rx = x - i.x;
      const r2 = rx * rx + y * y;
      const f = (COULOMB * i.q) / (r2 * Math.sqrt(r2));
      ex += f * rx;
      ey += f * y;
    }
    return { ex, ey };
  };
  // Started closer together where the charge has crowded, by adding it up round the dome.
  const n = 720;
  const running = [0];
  for (let i = 0; i < n; i++) {
    const a = -Math.PI + ((i + 0.5) / n) * 2 * Math.PI;
    const e = field(R * 1.0005 * Math.cos(a), R * 1.0005 * Math.sin(a));
    running.push(running[i] + Math.max(0, e.ex * Math.cos(a) + e.ey * Math.sin(a)));
  }
  const lines = cfg.lines;
  const out: Float64Array[][] = [];
  const step = R / 40;
  for (let k = 0; k < lines; k++) {
    const want = ((k + 0.5) / lines) * running[n];
    const i = running.findIndex((v) => v >= want);
    const a = -Math.PI + ((i - 0.5) / n) * 2 * Math.PI;
    let x = R * 1.001 * Math.cos(a);
    let y = R * 1.001 * Math.sin(a);
    const xs = [x];
    const ys = [y];
    for (let j = 0; j < 900; j++) {
      const f = field(x, y);
      const size = Math.hypot(f.ex, f.ey);
      if (!(size > 0)) break;
      const mid = field(x + (step / 2) * (f.ex / size), y + (step / 2) * (f.ey / size));
      const m = Math.hypot(mid.ex, mid.ey) || 1;
      x += (step * mid.ex) / m;
      y += (step * mid.ey) / m;
      xs.push(x);
      ys.push(y);
      if (Math.hypot(x - (far - d.ball / 100), y) <= d.ball / 100 || Math.hypot(x, y) > 6 * R) break;
    }
    out.push([Float64Array.from(xs, (v) => v * 100), Float64Array.from(ys, (v) => v * 100)]);
  }
  return out;
}

function sparkScene(cfg: MagnetsConfig, t: number, lines: Float64Array[][]): Layer[] {
  const d = domeFrom(cfg.values);
  const state = domeAt(d, t);
  const share = Math.min(1, state.volts / state.limit);
  const layers: Layer[] = [];
  const R = d.dome;
  const x2 = R + d.gap + d.ball;
  const floor = -R * 2;
  if (cfg.showLines && share > 0.01) {
    for (const [xs, ys] of lines) {
      layers.push({ type: 'polyline', xs, ys, colour: FIELD, width: 1.3, alpha: 0.12 + 0.75 * share });
      for (const m of alongLine({ xs, ys, closed: false }, R * 1.6)) layers.push({ ...headOn(m.x, m.y, m.ux, m.uy, R / 34, FIELD), alpha: 0.12 + 0.75 * share } as Layer);
    }
  }
  layers.push(closed([[-R * 0.16, floor], [R * 0.16, floor], [R * 0.16, -R * 0.95], [-R * 0.16, -R * 0.95]], '#334155'));
  layers.push(closed([[-R * 0.6, floor - R * 0.12], [R * 0.6, floor - R * 0.12], [R * 0.6, floor], [-R * 0.6, floor]], '#475569'));
  layers.push(disc(0, 0, R, '#64748b'));
  layers.push(line([[x2, -d.ball], [x2, floor]], '#cbd5e1', 2.5));
  [1, 0.62, 0.26].forEach((w, i) => layers.push(line([[x2 - R * 0.22 * w, floor - i * R * 0.09], [x2 + R * 0.22 * w, floor - i * R * 0.09]], '#cbd5e1', 2)));
  layers.push(words(x2, floor - R * 0.42, 'earthed', '#cbd5e1', 11));
  layers.push(disc(x2, 0, d.ball, '#64748b'));
  const signs = Math.round(18 * share);
  for (let i = 0; i < signs; i++) {
    const a = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (Math.PI / 10.5);
    layers.push(...marks([[R * 0.86 * Math.cos(a), R * 0.86 * Math.sin(a)]], '+', 14));
    if (i < 7) {
      const b = Math.PI + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.42;
      layers.push(...marks([[x2 + d.ball * 0.7 * Math.cos(b), d.ball * 0.7 * Math.sin(b)]], '−', 14));
    }
  }
  if (state.since < 0.14) {
    // A different jagged path each time, and the same one each time it is replayed.
    const jitter = (i: number) => {
      const v = Math.sin((state.sparks * 91.7 + i * 37.3) * 12.9898) * 43758.5453;
      return v - Math.floor(v) - 0.5;
    };
    const steps = 11;
    const path = Array.from({ length: steps + 1 }, (_, i): [number, number] => [
      R + (d.gap * i) / steps,
      i === 0 || i === steps ? 0 : d.gap * 0.32 * jitter(i),
    ]);
    layers.push({ ...line(path, '#c7d2fe', 7), alpha: 0.35 } as Layer, line(path, '#ffffff', 2.4));
  }
  return layers;
}

// ------------------------------------------------------------------ surface

export function MagnetsSurface({ tab }: { tab: TabState }) {
  const cfg = tab.magnets;
  const t = tab.timeline.t;
  const setMagnets = useStore((s) => s.setMagnets);
  const setViewport = useStore((s) => s.setViewport);
  const fitViewport = useStore((s) => s.fitViewport);
  const patchActive = useStore((s) => s.patchActive);
  const commit = useStore((s) => s.commit);
  const plotRef = usePlot2DRef();
  const settingsShown = useSettingsShown();
  const holding = useRef<{ id: string; dx: number; dy: number; moved: boolean } | null>(null);
  const board = isBoard(cfg.view);

  // ---- where the free pieces have got to
  const signature = `${cfg.view}:${JSON.stringify(cfg.view === 'charges' ? cfg.charges : cfg.pieces)}`;
  const slideRun = useMemo(() => startSliding(cfg.pieces), [signature]); // eslint-disable-line react-hooks/exhaustive-deps
  const driftRun = useMemo(() => startDrifting(cfg.charges), [signature]); // eslint-disable-line react-hooks/exhaustive-deps
  const [, again] = useState(0);
  const slideAt = Math.round(t / slideStep);
  const driftAt = Math.round(t / driftStep);
  const ready = cfg.view === 'magnets' ? slideTo(slideRun, slideAt, 12) : cfg.view === 'charges' ? driftTo(driftRun, driftAt, 12) : true;
  useEffect(() => {
    if (ready) return;
    const id = requestAnimationFrame(() => again((n) => n + 1));
    return () => cancelAnimationFrame(id);
  });
  const slid = cfg.view === 'magnets' ? Math.min(slideAt, slideRun.xs.length - 1) : 0;
  const drifted = cfg.view === 'charges' ? Math.min(driftAt, driftRun.places.length - 1) : 0;
  const pieces = useMemo(() => slidPieces(slideRun, slid), [slideRun, slid]);
  const charges = useMemo(() => driftedPieces(driftRun, drifted), [driftRun, drifted]);
  const laid = useMemo(() => layOut(cfg.view === 'magnets' ? pieces : []), [cfg.view, pieces]);

  const hanging = useMemo(() => swingBalls(hangingFrom(cfg.values), cfg.view === 'hanging' ? 12 : 0.01), [cfg.values, cfg.view]);
  const swung = Math.min(hanging.times.length - 1, Math.round(t / 0.002));
  const around = useMemo(() => (cfg.view === 'spark' ? domeLines(cfg) : []), [cfg.view, cfg.values, cfg.lines]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- framing: a board is left where it was put, and the set pieces fill the frame
  const h = hangingFrom(cfg.values);
  const d = domeFrom(cfg.values);
  const frameKey = board ? cfg.view : `${cfg.view}:${h.thread}:${h.apart}:${d.dome}:${d.gap}:${d.ball}`;
  useEffect(() => {
    if (board) return;
    if (cfg.view === 'hanging') {
      const wide = Math.max(h.apart / 2 + h.thread * 0.8, 6);
      fitViewport({ xMin: -wide, xMax: wide, yMin: -1.35 * h.thread, yMax: 0.12 * h.thread });
    } else if (cfg.view === 'spark') {
      const right = d.dome + d.gap + 2 * d.ball;
      fitViewport({ xMin: -1.7 * d.dome, xMax: Math.max(right + 0.8 * d.dome, 2 * d.dome), yMin: -2.7 * d.dome, yMax: 1.5 * d.dome });
    } else {
      fitViewport(FRAME[cfg.view]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frameKey, tab.id]);
  useSquareScales(plotRef, tab.viewport, true, board ? 'derive-y' : 'contain');

  const layers = useMemo((): Layer[] => {
    switch (cfg.view) {
      case 'magnets':
        return magnetsScene(tab, pieces, laid);
      case 'charges':
        return chargesScene(tab, charges);
      case 'rubbing':
        return rubbingScene(cfg, t);
      case 'hanging':
        return hangingScene(cfg, hanging.left[swung], hanging.right[swung]);
      default:
        return sparkScene(cfg, t, around);
    }
    // The clock only matters here to the views that read it directly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cfg, tab.viewport, pieces, charges, laid, board ? 0 : t, hanging, around]);

  const scene: PlotScene = {
    viewport: tab.viewport,
    layers,
    showGrid: board && tab.showGrid,
    showMinorGrid: false,
    showAxes: false,
    ...(board ? { xLabel: 'centimetres' } : { ticksX: [], ticksY: [] }),
  };

  // ---- moving things about
  const hit = useCallback(
    (x: number, y: number): { id: string; x: number; y: number } | null => {
      const reach = (tab.viewport.xMax - tab.viewport.xMin) / 90;
      const list = cfg.view === 'magnets' ? [...pieces].reverse().sort((a, b) => Number(b.kind === 'compass') - Number(a.kind === 'compass')) : [...charges].reverse();
      const found = list.find((p) => (cfg.view === 'magnets' ? within(p as Piece, x, y, reach) : near(p as ChargePiece, x, y, reach)));
      return found ? { id: found.id, x: found.x, y: found.y } : null;
    },
    [cfg.view, pieces, charges, tab.viewport],
  );

  const place = useCallback(
    (x: number, y: number) => {
      const id = uid('p');
      const tidy = (v: number) => Math.round(v * 2) / 2;
      const at = { id, x: tidy(x), y: tidy(y), angle: 0, free: false };
      commit();
      if (cfg.view === 'magnets') {
        const kind = cfg.tool as PieceKind;
        const spec = PIECE_BY_KIND.get(kind);
        const count = cfg.pieces.filter((p) => p.kind === kind).length;
        const label = `${spec?.name ?? kind}${count ? ` ${count + 1}` : ''}`;
        const piece: Piece = { ...at, kind, angle: kind === 'earth' ? 90 : 0, label, values: pieceValues(kind) };
        setMagnets({ pieces: [...cfg.pieces, piece], selectedId: id, tool: 'select' });
      } else {
        const kind = cfg.tool as ChargeKind;
        const spec = CHARGE_BY_KIND.get(kind);
        const count = cfg.charges.filter((p) => p.kind === kind).length;
        const label = `${spec?.name ?? kind}${count ? ` ${count + 1}` : ''}`;
        setMagnets({ charges: [...cfg.charges, { ...at, kind, label, values: chargeValues(kind) }], selectedId: id, tool: 'select' });
      }
      patchActive({ timeline: { ...tab.timeline, t: 0, playing: false } });
    },
    [cfg, commit, setMagnets, patchActive, tab.timeline],
  );

  const onPointerDown = useCallback(
    (e: { x: number; y: number; button: number }): boolean => {
      if (e.button !== 0 || !board) return false;
      const known = cfg.view === 'magnets' ? PIECE_BY_KIND.has(cfg.tool as PieceKind) : CHARGE_BY_KIND.has(cfg.tool as ChargeKind);
      if (cfg.tool !== 'select' && known) {
        place(e.x, e.y);
        return true;
      }
      const found = hit(e.x, e.y);
      if (found?.id !== cfg.selectedId) setMagnets({ selectedId: found?.id ?? null });
      if (!found) return false;
      holding.current = { id: found.id, dx: found.x - e.x, dy: found.y - e.y, moved: false };
      return true;
    },
    [board, cfg.view, cfg.tool, cfg.selectedId, place, hit, setMagnets],
  );

  const onPointerMove = useCallback(
    (e: { x: number; y: number; shiftKey: boolean }) => {
      const held = holding.current;
      if (!held) return;
      const x = Math.round((e.x + held.dx) * 10) / 10;
      const y = Math.round((e.y + held.dy) * 10) / 10;
      if (!held.moved) {
        held.moved = true;
        commit();
        if (tab.timeline.t > 0 || tab.timeline.playing) patchActive({ timeline: { ...tab.timeline, t: 0, playing: false } });
      }
      if (cfg.view === 'magnets') setMagnets({ pieces: cfg.pieces.map((p) => (p.id === held.id ? { ...p, x, y } : p)) });
      else setMagnets({ charges: cfg.charges.map((p) => (p.id === held.id ? { ...p, x, y } : p)) });
    },
    [cfg.view, cfg.pieces, cfg.charges, commit, setMagnets, patchActive, tab.timeline],
  );

  const onPointerUp = useCallback(() => {
    holding.current = null;
  }, []);

  // ---- dials
  const dials = cfg.dials.flatMap((dial): DialView[] => {
    if (!board) {
      const [view, key] = dial.id.split('.');
      const spec = view === cfg.view ? STATIC_SETTINGS[view as StaticView]?.find((v) => v.key === key) : undefined;
      return spec ? [dialView(dial, spec, cfg.values[dial.id])] : [];
    }
    const found = cfg.view === 'magnets' ? pieceDial(cfg.pieces, dial.id) : chargeDial(cfg.charges, dial.id);
    return found ? [dialView(dial, found.spec, found.value, found.piece.label)] : [];
  });
  const turn = (id: string, value: number) => {
    commit();
    if (!board) {
      setMagnets({ values: { ...cfg.values, [id]: value } });
      return;
    }
    if (cfg.view === 'magnets') {
      const next = pieceDial(cfg.pieces, id)?.set(value);
      if (next) setMagnets({ pieces: next });
    } else {
      const next = chargeDial(cfg.charges, id)?.set(value);
      if (next) setMagnets({ charges: next });
    }
    if (tab.timeline.t > 0) patchActive({ timeline: { ...tab.timeline, t: 0 } });
  };

  // The one that has been picked out, or the only one there is.
  const compasses = cfg.view === 'magnets' ? pieces.filter((p) => p.kind === 'compass') : [];
  const compass = compasses.find((p) => p.id === cfg.selectedId) ?? (compasses.length === 1 ? compasses[0] : undefined);
  /** The way a field line is found with one compass and a pencil: a dot at each
   * end of the needle, then the compass moved up so its tail is on the last. */
  const markAndMove = () => {
    if (!compass) return;
    const b = fieldAt(laid, compass.x / 100, compass.y / 100);
    const size = Math.hypot(b.x, b.y);
    if (!(size > 0)) return;
    const reach = 0.72;
    const ux = (reach * b.x) / size;
    const uy = (reach * b.y) / size;
    const tail = { x: compass.x - ux, y: compass.y - uy };
    const tip = { x: compass.x + ux, y: compass.y + uy };
    const last = cfg.marks[cfg.marks.length - 1];
    const joined = last && Math.hypot(last.x - tail.x, last.y - tail.y) < 0.25;
    commit();
    setMagnets({
      marks: [...cfg.marks, ...(joined ? [] : [tail]), tip],
      pieces: cfg.pieces.map((p) => (p.id === compass.id ? { ...p, x: tip.x + ux, y: tip.y + uy } : p)),
    });
  };

  const readings = readingsOf(cfg, pieces, charges, compass, laid, t, hanging.left[swung], hanging.right[swung]);
  const nothing = !settingsShown && !readings.length && !dials.length && !cfg.showEquations && !compass;

  return (
    <SandboxLayout
      storageKey="magnets"
      canvas={
        <div className="flex h-full w-full flex-col">
          {settingsShown && board && <Tools cfg={cfg} onTool={(tool) => setMagnets({ tool })} />}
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
        nothing ? null : (
          <>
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
            {compass && (
              <div className="flex gap-2 border-b border-edge px-3 py-2.5">
                <Button variant="accent" className="flex-1" onClick={markAndMove} testId="mark-needle">
                  Mark the needle and move on
                </Button>
                {cfg.marks.length > 0 && (
                  <Button
                    onClick={() => {
                      commit();
                      setMagnets({ marks: [] });
                    }}
                  >
                    Clear
                  </Button>
                )}
              </div>
            )}
            {cfg.showEquations && <AnalyticCard result={explain(cfg)} />}
          </>
        )
      }
    />
  );
}

interface Reading {
  label: string;
  value: string;
}

function readingsOf(cfg: MagnetsConfig, pieces: Piece[], charges: ChargePiece[], compass: Piece | undefined, board: Board, t: number, a: number, b: number): Reading[] {
  const newtons = (x: number, y: number) => written(Math.hypot(x, y), { unit: 'N' });
  switch (cfg.view) {
    case 'magnets':
      return [
        ...(compass ? [compass] : []).map((p) => {
            const f = fieldAt(board, p.x / 100, p.y / 100);
            return { label: `Field at ${p.label || 'the compass'}`, value: written(Math.hypot(f.x, f.y), { unit: 'T' }) };
        }),
        ...(cfg.showForces
          ? pieces.flatMap((p, i) => {
              if (p.kind === 'compass' || p.kind === 'earth' || pieces.filter((q) => q.kind !== 'compass').length < 2) return [];
              const f = forceOn(board, i);
              return [{ label: `Push on ${p.label || PIECE_BY_KIND.get(p.kind)?.name}`, value: newtons(f.x, f.y) }];
            })
          : []),
      ];
    case 'charges':
      return [
        ...charges
          .filter((p) => p.kind === 'probe')
          .map((p) => {
            const e = electricField(charges, p.x / 100, p.y / 100);
            return { label: `Field at ${p.label || 'the test charge'}`, value: written(Math.hypot(e.x, e.y), { unit: 'N/C' }) };
          }),
        ...(cfg.showForces
          ? charges.filter((p) => charges.some((q) => q.id !== p.id && q.kind !== 'probe')).map((p) => {
              const f = electricForce(charges, p);
              return { label: `Push on ${p.label || CHARGE_BY_KIND.get(p.kind)?.name}`, value: newtons(f.x, f.y) };
            })
          : []),
        ...(charges.filter((p) => p.kind === 'sphere').length === 2 && charges.length === 2
          ? [{ label: 'Distance between centres', value: `${Math.hypot(charges[0].x - charges[1].x, charges[0].y - charges[1].y).toFixed(1)} cm` }]
          : []),
      ];
    case 'rubbing': {
      const moved = electronsMoved(cfg.values['rubbing.rate'] * t);
      const q = moved * ELECTRON_CHARGE * 1e9;
      const signed = (v: number) => `${v > 0.05 ? '+' : v < -0.05 ? '−' : ''}${Math.abs(v).toFixed(1)} nC`;
      const way = cfg.rod === 'polythene' ? -1 : 1;
      return [
        { label: 'Electrons moved', value: `${(moved / 1e9).toFixed(0)} billion` },
        { label: 'Charge on the rod', value: signed(way * q) },
        { label: 'Charge on the cloth', value: signed(-way * q) },
        { label: 'Both together', value: '0.0 nC' },
      ];
    }
    case 'hanging': {
      const h = hangingFrom(cfg.values);
      const force = hangingForce(h, a, b);
      const xa = -h.apart / 2 - h.thread * Math.sin(a);
      const xb = h.apart / 2 + h.thread * Math.sin(b);
      const apart = Math.hypot(xb - xa, h.thread * (Math.cos(a) - Math.cos(b)));
      return [
        { label: force > 0 ? 'Push apart' : force < 0 ? 'Pull together' : 'Force between them', value: written(Math.abs(force), { unit: 'N' }) },
        { label: 'Distance between centres', value: `${apart.toFixed(1)} cm` },
        { label: 'Weight of each', value: written((h.mass / 1000) * 9.81, { unit: 'N' }) },
      ];
    }
    default: {
      const d = domeFrom(cfg.values);
      const state = domeAt(d, t);
      return [
        { label: 'Voltage of the dome', value: written(state.volts, { unit: 'V' }) },
        { label: 'Strongest field in the gap', value: `${((state.volts * fieldPerVolt(d).strongest) / 1e6).toFixed(2)} MV/m` },
        { label: 'Air breaks down at', value: `${(BREAKDOWN / 1e6).toFixed(0)} MV/m` },
        { label: 'Sparks so far', value: String(state.sparks) },
      ];
    }
  }
}

function explain(cfg: MagnetsConfig): AnalyticResult {
  const plain = { quantities: [], overlay: null };
  switch (cfg.view) {
    case 'magnets':
      return {
        ...plain,
        title: 'Field lines',
        equations: [
          String.raw`B = \frac{\mu_0 I}{2\pi r}\quad\text{(a long wire)}`,
          String.raw`B = \frac{\mu_0 N I}{L}\quad\text{(inside a long coil)}`,
          String.raw`F = B I l\quad\text{(on any current)}`,
        ],
        caveat:
          'The lines run from north to south, and there is the same flux between each and the next, so they crowd where the field is strong. The board is a slice through pieces that carry on down into it: fields and forces fall off a little more slowly than round real bar magnets, and the iron never fills up.',
      };
    case 'charges':
      return {
        ...plain,
        title: 'Coulomb’s law',
        equations: [String.raw`F = \frac{Qq}{4\pi\varepsilon_0 r^2},\qquad E = \frac{F}{q}`, String.raw`V = \frac{Q}{4\pi\varepsilon_0 r}`],
        caveat: 'The lines run from positive to negative, and the number on each charge is in proportion to it. Charge stays where it is put, as on plastic: on metal it would shift when another charge came near.',
      };
    case 'rubbing':
      return {
        ...plain,
        title: 'Only electrons move',
        equations: [String.raw`Q = ne,\qquad e = 1.60\times10^{-19}\ \text{C}`],
        caveat: 'Each moving mark stands for thirty billion electrons. How many move in one stroke depends on the day and the damp; the total, tens of nanocoulombs, is what rods in classrooms are measured to carry.',
      };
    case 'hanging':
      return {
        ...plain,
        title: 'A ball in equilibrium',
        equations: [String.raw`\tan\theta = \frac{F}{mg},\qquad F = \frac{Q_1 Q_2}{4\pi\varepsilon_0 r^2}`],
        caveat: 'The push is the same size on both, however unequal their charges. Balls that touch stay together here; metal ones would share their charge and fly apart.',
      };
    default:
      return {
        ...plain,
        title: 'When air stops insulating',
        equations: [String.raw`Q = It,\qquad E_{\text{spark}} \approx 3\times10^{6}\ \text{V m}^{-1}`],
        caveat: 'The charge crowds towards the earthed ball, so the field is strongest there. The voltages it sparks at are within a tenth of those measured for real sphere gaps; dampness and dust would lower them.',
      };
  }
}

function Tools({ cfg, onTool }: { cfg: MagnetsConfig; onTool: (tool: MagnetsConfig['tool']) => void }) {
  const list: { kind: MagnetsConfig['tool']; name: string }[] = [
    { kind: 'select', name: 'Move' },
    ...(cfg.view === 'magnets' ? PIECE_SPECS : CHARGE_SPECS).map((s) => ({ kind: s.kind, name: s.name })),
  ];
  return (
    <div className="flex flex-wrap items-center gap-1 border-b border-edge bg-surface-0 px-2 py-1.5">
      {list.map((tool) => (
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
      <span className="ml-1 text-2xs text-ink-faint">{cfg.tool === 'select' ? 'Drag anything to move it.' : 'Click the board to put one down.'}</span>
    </div>
  );
}

// ------------------------------------------------------------------ panel

export function MagnetsPanel({ tab }: { tab: TabState }) {
  const cfg = tab.magnets;
  const setMagnets = useStore((s) => s.setMagnets);
  const patchActive = useStore((s) => s.patchActive);
  const fitViewport = useStore((s) => s.fitViewport);
  const commit = useStore((s) => s.commit);
  const board = isBoard(cfg.view);
  const magnetic = cfg.view === 'magnets';
  const list: (Piece | ChargePiece)[] = magnetic ? cfg.pieces : cfg.charges;
  const selected = board ? list.find((p) => p.id === cfg.selectedId) : undefined;
  const spec = selected ? (magnetic ? PIECE_BY_KIND.get(selected.kind as PieceKind) : CHARGE_BY_KIND.get(selected.kind as ChargeKind)) : undefined;
  const turns = magnetic ? !!PIECE_BY_KIND.get(selected?.kind as PieceKind)?.turns : selected?.kind === 'plate';
  const slides = magnetic ? !!PIECE_BY_KIND.get(selected?.kind as PieceKind)?.slides : !!selected && selected.kind !== 'plate';

  const edit = (patch: Partial<MagnetsConfig>) => {
    commit();
    setMagnets(patch);
    if (tab.timeline.t > 0 && board) patchActive({ timeline: { ...tab.timeline, t: 0 } });
  };
  const patch = (next: Partial<Piece>) => {
    if (!selected) return;
    const change = <T extends { id: string }>(p: T): T => (p.id === selected.id ? { ...p, ...next } : p);
    edit(magnetic ? { pieces: cfg.pieces.map(change) } : { charges: cfg.charges.map(change) });
  };
  const setDials = (dials: Dial[]) => {
    commit();
    setMagnets({ dials });
  };

  return (
    <>
      <Collapsible title="Show">
        <Select
          value={cfg.view}
          options={VIEWS}
          onChange={(view) => {
            commit();
            setMagnets({ view: view as View, tool: 'select', selectedId: null, ...(view === 'charges' || view === 'spark' ? { lines: 16 } : view === 'magnets' ? { lines: 24 } : {}) });
            const clock = CLOCK[view as View];
            patchActive({ timeline: { ...tab.timeline, t: 0, playing: false, tMax: clock.seconds, speed: clock.speed } });
            fitViewport(FRAME[view as View]);
          }}
        />
      </Collapsible>

      {board && (
        <Collapsible key={selected?.id ?? 'none'} title={selected ? selected.label || spec?.name || 'Piece' : 'Nothing selected'} defaultOpen={!!selected}>
          {!selected && (
            <p className="text-2xs leading-relaxed text-ink-faint">Pick something from the row above the board and click to put it down. Click it again to change it here.</p>
          )}
          {selected && spec && (
            <>
              {spec.blurb && <Callout>{spec.blurb}</Callout>}
              <Field label="Name">
                <TextField value={selected.label} onChange={(label) => patch({ label })} />
              </Field>
              <SettingFields
                specs={spec.values}
                idOf={(v) => `${selected.id}.${v.key}`}
                valueOf={(v) => selected.values[v.key] ?? v.default}
                onChange={(v, value) => patch({ values: { ...selected.values, [v.key]: value } })}
                dials={cfg.dials}
                onDials={setDials}
              />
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
              {turns && (
                <Field label={`Turned by ${Math.round(selected.angle)}°`}>
                  <Slider value={selected.angle} min={-180} max={180} step={5} onChange={(angle) => patch({ angle })} />
                </Field>
              )}
              {slides && (
                <Toggle
                  label="Free to move"
                  hint={magnetic ? 'Slides left and right when you press play, as though on a track.' : 'Drifts wherever it is pushed when you press play, as though on ice.'}
                  checked={selected.free}
                  onChange={(free) => patch({ free })}
                />
              )}
              <Row>
                {turns && (
                  <Button className="flex-1" onClick={() => patch({ angle: ((selected.angle + 360) % 360) - 180 })}>
                    Turn it round
                  </Button>
                )}
                <Button
                  className="flex-1"
                  onClick={() => edit(magnetic ? { pieces: cfg.pieces.filter((p) => p.id !== selected.id), selectedId: null } : { charges: cfg.charges.filter((p) => p.id !== selected.id), selectedId: null })}
                >
                  <IconTrash /> Remove
                </Button>
              </Row>
            </>
          )}
        </Collapsible>
      )}

      {!board && (
        <Collapsible title="Settings">
          {cfg.view === 'rubbing' && (
            <Field label="The rod is">
              <Select
                value={cfg.rod}
                options={[
                  { value: 'polythene', label: 'Polythene, which takes electrons' },
                  { value: 'acetate', label: 'Acetate, which loses them' },
                ]}
                onChange={(rod) => edit({ rod: rod as MagnetsConfig['rod'] })}
              />
            </Field>
          )}
          <SettingFields
            specs={STATIC_SETTINGS[cfg.view as StaticView]}
            idOf={(v) => `${cfg.view}.${v.key}`}
            valueOf={(v) => cfg.values[`${cfg.view}.${v.key}`]}
            onChange={(v, value) => edit({ values: { ...cfg.values, [`${cfg.view}.${v.key}`]: value } })}
            dials={cfg.dials}
            onDials={setDials}
          />
        </Collapsible>
      )}

      <Collapsible title="Display">
        {cfg.view !== 'rubbing' && cfg.view !== 'hanging' && (
          <>
            <Toggle label="Field lines" checked={cfg.showLines} onChange={(showLines) => setMagnets({ showLines })} />
            {cfg.showLines && (
              <Field label={magnetic ? `About ${cfg.lines} lines` : cfg.view === 'spark' ? `${cfg.lines} lines` : `${cfg.lines} lines from the largest charge`}>
                <Slider value={cfg.lines} min={4} max={60} step={1} onChange={(lines) => setMagnets({ lines, lineScale: null })} />
              </Field>
            )}
            {cfg.showLines && magnetic && (
              <Toggle
                label="Stronger means more lines"
                hint="Keeps the flux between lines as it is now, whatever changes. Otherwise the lines are spaced to fill the board."
                checked={cfg.lineScale !== null}
                onChange={(on) => setMagnets({ lineScale: on ? lineSpacing(cfg, tab.viewport) : null })}
              />
            )}
          </>
        )}
        {board && (
          <>
            <Toggle label="Arrows across the board" hint="Which way the field points, everywhere. Not how strong it is." checked={cfg.showArrows} onChange={(showArrows) => setMagnets({ showArrows })} />
            {!magnetic && <Toggle label="Lines of equal voltage" checked={cfg.showPotential} onChange={(showPotential) => setMagnets({ showPotential })} />}
            <Toggle label="Names" checked={cfg.showNames} onChange={(showNames) => setMagnets({ showNames })} />
          </>
        )}
        {cfg.view !== 'rubbing' && cfg.view !== 'spark' && <Toggle label="Forces" checked={cfg.showForces} onChange={(showForces) => setMagnets({ showForces })} />}
        <Toggle label="Governing equations" checked={cfg.showEquations} onChange={(showEquations) => setMagnets({ showEquations })} />
      </Collapsible>

      {board && <ViewPanel tab={tab} />}
    </>
  );
}

// ------------------------------------------------------------------ export

/** The field along the middle of the board, which is what there is to plot. */
export function magnetsCsv(tab: TabState): string | null {
  const cfg = tab.magnets;
  const { xMin, xMax, yMin, yMax } = tab.viewport;
  const middle = (yMin + yMax) / 2;
  const xs = Array.from({ length: 201 }, (_, i) => xMin + (i / 200) * (xMax - xMin));
  if (cfg.view === 'magnets') {
    const board = layOut(cfg.pieces);
    return toCsv(
      ['x (cm)', 'y (cm)', 'Bx (T)', 'By (T)'],
      xs.map((x) => {
        const b = fieldAt(board, x / 100, middle / 100);
        return [x, middle, b.x, b.y];
      }),
    );
  }
  if (cfg.view === 'charges') {
    return toCsv(
      ['x (cm)', 'y (cm)', 'Ex (N/C)', 'Ey (N/C)', 'V (V)'],
      xs.map((x) => {
        const e = electricField(cfg.charges, x / 100, middle / 100);
        return [x, middle, e.x, e.y, electricPotential(cfg.charges, x / 100, middle / 100)];
      }),
    );
  }
  if (cfg.view === 'hanging') {
    const run = swingBalls(hangingFrom(cfg.values), 12);
    return toCsv(
      ['t (s)', 'left angle (deg)', 'right angle (deg)'],
      Array.from({ length: 601 }, (_, i) => i * 10).map((k) => [run.times[k], (run.left[k] * 180) / Math.PI, (run.right[k] * 180) / Math.PI]),
    );
  }
  if (cfg.view === 'spark') {
    const d = domeFrom(cfg.values);
    return toCsv(
      ['t (s)', 'voltage (V)'],
      Array.from({ length: 601 }, (_, i) => i / 100).map((t) => [t, domeAt(d, t).volts]),
    );
  }
  return null;
}
