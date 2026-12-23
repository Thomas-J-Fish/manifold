/* Turning a tab's expression list into a plot scene.
 *
 * Kept apart from the React component so it can be reasoned about — and tested
 * — as a pure function of (expressions, parameters, viewport) → layers.
 */

import {
  areaUnit,
  errorSizes,
  formulasOf,
  labelText,
  rangeOf,
  sequenceOf,
  spoken,
  typeset,
  usesPrevious,
  within,
} from '../core/expressions';
import { freeSymbols, parseExpression } from '../core/math/compile';
import { FUNCTIONS } from '../core/math/functions';
import { derivative, findExtrema, findRoots, integrate } from '../core/math/numeric';
import { marchingSquares, sampleFunction, sampleParametric, type Viewport as SampleView } from '../core/math/sampling';
import type { EvalScope } from '../core/math/scope';
import { BOUND_VARIABLES, type AxesConfig, type ExpressionItem } from '../core/types';
import type { Layer, PlotScene } from '../plot/scene';
import { withAlpha } from '../plot/scene';

export interface GraphResult {
  layers: Layer[];
  legend: NonNullable<PlotScene['legend']>;
  /** Per-expression diagnostics for the sidebar and the readout. */
  notes: { id: string; label: string; text: string }[];
  errors: { id: string; message: string }[];
}

export interface BuildOptions {
  expressions: ExpressionItem[];
  scope: EvalScope;
  view: SampleView;
  /** Analytical extras cost real time; skipped while an animation is running. */
  detailed: boolean;
  /** What the axes measure, for results that ought to have a unit. */
  axes?: AxesConfig;
}

export function buildGraphScene(opts: BuildOptions): GraphResult {
  const { expressions, scope, view, detailed, axes } = opts;
  const layers: Layer[] = [];
  const legend: GraphResult['legend'] = [];
  const notes: GraphResult['notes'] = [];
  const errors: GraphResult['errors'] = [];

  /** Everything in the key belongs to an expression that wants to be there. */
  const name = (expr: ExpressionItem, entry: GraphResult['legend'][number]) => {
    if (expr.inKey) legend.push(entry);
  };

  expressions.forEach((expr, index) => {
    if (!expr.visible || expr.kind === 'definition' || !expr.source.trim()) return;
    const label = expr.label ? labelText(expr.label, scope) : defaultLabel(expr, index);

    switch (expr.kind) {
      case 'function': {
        const { fn: everywhere, error } = scope.compile1(expr.source, 'x');
        const range = rangeOf(expr, scope);
        if (error || range.error) {
          errors.push({ id: expr.id, message: error ?? range.error ?? '' });
          return;
        }
        const fn = within(everywhere, range);
        const part = clipView(view, range);
        name(expr, { label, colour: expr.colour, dashed: expr.style !== 'solid' });
        if (!part) return;
        /* Sampled from the function itself over exactly the stretch wanted,
         * not from the clipped one over the whole window: that would start the
         * curve at whichever sample happened to come first after the start. */
        const segments = sampleFunction(everywhere, part);
        if (expr.fill) {
          layers.push({ type: 'area', segments, baseline: 0, colour: withAlpha(expr.colour, 0.18) });
        }
        if (expr.showIntegral) {
          // There is no area where there is no curve, so the limits stop at its ends.
          const inRange = (x: number) => Math.max(range.lo, Math.min(range.hi, x));
          const from = inRange(expr.integralFrom);
          const to = inRange(expr.integralTo);
          const shaded = sampleFunction(everywhere, { ...view, xMin: Math.min(from, to), xMax: Math.max(from, to) });
          layers.push({ type: 'area', segments: shaded, baseline: 0, colour: withAlpha(expr.colour, 0.3) });
          const result = integrate(everywhere, from, to, 1e-10);
          const unit = axes ? areaUnit(axes) : '';
          notes.push({
            id: expr.id,
            label,
            text: `∫ from ${trim(from)} to ${trim(to)} = ${trim(result.value, 8)}${unit && ` ${unit}`}${
              result.converged ? '' : ' (did not fully converge)'
            }`,
          });
          layers.push({ type: 'vline', x: from, colour: withAlpha(expr.colour, 0.6), style: 'dotted', width: 1 });
          layers.push({ type: 'vline', x: to, colour: withAlpha(expr.colour, 0.6), style: 'dotted', width: 1 });
        }
        layers.push({
          type: 'curve',
          segments,
          colour: expr.colour,
          width: expr.width,
          style: expr.style,
        });
        if (expr.showDerivative) {
          const dSegments = sampleFunction((x) => derivative(everywhere, x), part);
          layers.push({
            type: 'curve',
            segments: dSegments,
            colour: expr.colour,
            width: Math.max(1, expr.width - 0.6),
            style: 'dashed',
            alpha: 0.65,
          });
          name(expr, { label: `${label}′`, colour: expr.colour, dashed: true });
        }
        if (expr.showFeatures && detailed) {
          // Root and extremum finding sweeps the whole visible range twice, so
          // it is skipped during playback where the plot changes every frame.
          for (const r of findRoots(fn, part.xMin, part.xMax, 1400)) {
            layers.push({ type: 'marker', x: r, y: 0, label: `x = ${trim(r, 6)}`, colour: expr.colour, radius: 3.5 });
          }
          for (const e of findExtrema(fn, part.xMin, part.xMax, 900)) {
            if (e.y < view.yMin || e.y > view.yMax) continue;
            layers.push({
              type: 'marker',
              x: e.x,
              y: e.y,
              label: `${e.kind === 'max' ? 'max' : 'min'} ${trim(e.y, 5)}`,
              colour: expr.colour,
              radius: 3.5,
              offset: [8, e.kind === 'max' ? -10 : 12],
            });
          }
        }
        break;
      }

      case 'parametric': {
        const cx = scope.compile1(expr.source, 't');
        const cy = scope.compile1(expr.source2 || '0', 't');
        if (cx.error || cy.error) {
          errors.push({ id: expr.id, message: cx.error ?? cy.error ?? 'Invalid parametric curve' });
          return;
        }
        // The two closures share one frame, so t must be written by whichever
        // is called last; sampling calls them in lock-step, which is safe.
        const segments = sampleParametric(cx.fn, cy.fn, expr.tMin, expr.tMax, view);
        layers.push({ type: 'curve', segments, colour: expr.colour, width: expr.width, style: expr.style });
        name(expr, { label, colour: expr.colour, dashed: expr.style !== 'solid' });
        break;
      }

      case 'polar': {
        // θ, `theta` and `t` all name the angle; see BOUND_VARIABLES.
        const { fn: radial, error } = scope.compileAliased(expr.source, BOUND_VARIABLES.polar);
        if (error) {
          errors.push({ id: expr.id, message: error });
          return;
        }
        /* Two separate conversions, and conflating them is the trap.
         *
         * `radial` is the user's expression: it is handed θ in whatever units
         * this tab works in, because that is what the cos(θ) *inside* it
         * expects. The mapping to Cartesian is the plotter's own arithmetic and
         * is always in radians, whatever the tab says. Getting this wrong draws
         * a cardioid wound 57 times round the origin, which looks like a
         * sampling bug rather than a units one. */
        const toRadians = scope.angleMode === 'deg' ? Math.PI / 180 : 1;
        const segments = sampleParametric(
          (a) => radial(a) * Math.cos(a * toRadians),
          (a) => radial(a) * Math.sin(a * toRadians),
          expr.tMin,
          expr.tMax,
          view,
        );
        layers.push({ type: 'curve', segments, colour: expr.colour, width: expr.width, style: expr.style });
        name(expr, { label, colour: expr.colour, dashed: expr.style !== 'solid' });
        break;
      }

      case 'implicit': {
        const { fn, error } = scope.compile2(expr.source, 'x', 'y');
        if (error) {
          errors.push({ id: expr.id, message: error });
          return;
        }
        const data = marchingSquares(fn, view, 0, detailed ? 300 : 180);
        layers.push({ type: 'segments', data, colour: expr.colour, width: expr.width, style: expr.style });
        name(expr, { label, colour: expr.colour, dashed: expr.style !== 'solid' });
        break;
      }

      case 'inequality': {
        const { fn, error } = scope.compile2(expr.source, 'x', 'y');
        if (error) {
          errors.push({ id: expr.id, message: error });
          return;
        }
        const mask = buildMask(fn, view, expr.colour, detailed ? 260 : 150);
        if (mask) layers.push({ type: 'image', ...mask, alpha: 0.42, smooth: true });
        const boundary = marchingSquares(fn, view, 0, detailed ? 280 : 160);
        layers.push({ type: 'segments', data: boundary, colour: expr.colour, width: 1.6 });
        name(expr, { label, colour: expr.colour });
        break;
      }

      case 'points': {
        const parsed = parsePoints(expr.source);
        if (!parsed.length) {
          errors.push({ id: expr.id, message: 'No points could be read. Use "x, y" per line.' });
          return;
        }
        const ex = errorSizes(expr.errorX, parsed, scope);
        const ey = errorSizes(expr.errorY, parsed, scope);
        if (ex.error || ey.error) errors.push({ id: expr.id, message: ex.error ?? ey.error ?? '' });
        const xs = parsed.map((p) => p[0]);
        const ys = parsed.map((p) => p[1]);
        if (ex.sizes || ey.sizes) {
          layers.push({ type: 'errorbars', xs, ys, ex: ex.sizes, ey: ey.sizes, colour: withAlpha(expr.colour, 0.75) });
        }
        layers.push(...pointLayers(expr, xs, ys));
        const area = expr.joined && expr.fill ? areaUnderPoints(xs, ys) : null;
        if (area !== null) {
          const unit = axes ? areaUnit(axes) : '';
          notes.push({ id: expr.id, label, text: `area under the line = ${spoken(area, 8)}${unit && ` ${unit}`}` });
        }
        // How many there are matters for a set of readings, and not for the
        // corners of a line drawn by hand.
        name(expr, { label: expr.joined ? label : `${label} (${parsed.length})`, colour: expr.colour, dot: !expr.joined });
        break;
      }

      case 'sequence': {
        const sequence = sequenceOf(expr, scope);
        if (sequence.error) {
          errors.push({ id: expr.id, message: sequence.error });
          return;
        }
        layers.push(...pointLayers(expr, sequence.ns, sequence.values));
        name(expr, { label, colour: expr.colour, dot: !expr.joined });
        const { terms } = sequence;
        const first = terms.slice(0, 5).map((v) => spoken(v, 6)).join(', ');
        notes.push({ id: expr.id, label, text: `${first}${terms.length > 5 ? ', …' : ''}` });
        if (expr.runningTotal && terms.length) {
          const total = sequence.values[sequence.values.length - 1];
          notes.push({ id: expr.id, label, text: `total of ${terms.length} terms = ${spoken(total, 8)}` });
        }
        if (sequence.cut) {
          errors.push({ id: expr.id, message: `Only the first ${terms.length} terms are drawn.` });
        }
        break;
      }

      case 'label': {
        const across = scope.compile0(expr.source);
        const up = scope.compile0(expr.source2 || '0');
        if (across.error || up.error) {
          errors.push({ id: expr.id, message: `Where this label goes: ${across.error ?? up.error}` });
          return;
        }
        // Not `label`, which falls back to a name for the key; these are words
        // on the graph, and with none there is nothing to put there.
        const text = labelText(expr.label, scope);
        const [x, y] = [across.fn(), up.fn()];
        if (expr.dot) {
          layers.push({ type: 'marker', x, y, label: text, colour: expr.colour, radius: 4 });
        } else if (text) {
          layers.push({
            type: 'text',
            x,
            y,
            text,
            colour: expr.colour,
            align: 'center',
            baseline: 'middle',
            background: 'rgba(17, 20, 27, 0.8)',
            keepIn: true,
          });
        }
        break;
      }
    }
  });

  return { layers, legend, notes, errors };
}

/** The part of the window a curve is in, or nothing when it is all out of sight. */
function clipView(view: SampleView, range: { lo: number; hi: number }): SampleView | null {
  const xMin = Math.max(view.xMin, range.lo);
  const xMax = Math.min(view.xMax, range.hi);
  if (!(xMax > xMin)) return null;
  return { ...view, xMin, xMax, width: (view.width * (xMax - xMin)) / (view.xMax - view.xMin) };
}

/** A set of points as it was asked for: joined or not, shaded or not, in which shape. */
function pointLayers(expr: ExpressionItem, xs: number[], ys: number[]): Layer[] {
  const layers: Layer[] = [];
  if (expr.joined && expr.fill) {
    const under = { xs: Float64Array.from(xs), ys: Float64Array.from(ys), length: xs.length };
    layers.push({ type: 'area', segments: [under], baseline: 0, colour: withAlpha(expr.colour, 0.18) });
  }
  if (expr.joined) {
    layers.push({ type: 'polyline', xs, ys, colour: expr.colour, width: expr.width, style: expr.style });
  }
  if (expr.pointShape !== 'none') {
    layers.push({
      type: 'points',
      xs,
      ys,
      colour: expr.colour,
      shape: expr.pointShape,
      radius: Math.max(2, expr.width + 1),
    });
  }
  return layers;
}

/** The area between a joined line and the axis, by trapezia, which for straight
 *  lines is exact. Only when the points go steadily across: a line that doubles
 *  back has no single area under it. */
export function areaUnderPoints(xs: readonly number[], ys: readonly number[]): number | null {
  let total = 0;
  for (let i = 1; i < xs.length; i++) {
    if (xs[i] < xs[i - 1]) return null;
    total += ((ys[i] + ys[i - 1]) / 2) * (xs[i] - xs[i - 1]);
  }
  return total;
}

/** Rasterises the region where `fn` is positive, as a translucent overlay. */
function buildMask(
  fn: (x: number, y: number) => number,
  view: SampleView,
  colour: string,
  resolution: number,
): { image: ImageData; x0: number; y0: number; x1: number; y1: number } | null {
  if (typeof document === 'undefined') return null;
  const nx = Math.max(32, Math.min(resolution, 400));
  const ny = Math.max(32, Math.min(Math.round((resolution * view.height) / view.width), 400));
  const image = new ImageData(nx, ny);
  const rgb = hexToRgb(colour);
  const dx = (view.xMax - view.xMin) / (nx - 1);
  const dy = (view.yMax - view.yMin) / (ny - 1);
  for (let j = 0; j < ny; j++) {
    // Row 0 of an ImageData is the top of the picture, which is yMax.
    const y = view.yMax - j * dy;
    for (let i = 0; i < nx; i++) {
      const v = fn(view.xMin + i * dx, y);
      const k = (j * nx + i) * 4;
      if (Number.isFinite(v) && v > 0) {
        image.data[k] = rgb[0];
        image.data[k + 1] = rgb[1];
        image.data[k + 2] = rgb[2];
        image.data[k + 3] = 255;
      }
    }
  }
  return { image, x0: view.xMin, y0: view.yMin, x1: view.xMax, y1: view.yMax };
}

function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex.trim());
  if (!m) return [139, 124, 246];
  return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
}

/**
 * Symbols an expression list needs that nothing will bind for it.
 *
 * `defined` holds what the scope can supply everywhere — the clock, the
 * sliders, the names of definitions. Everything else depends on the kind of
 * expression the symbol appears in: `t` is the curve parameter in a parametric
 * plot and means nothing in a function of x. Anything left over is offered to
 * the user as a slider, which is the only honest thing to do with a name the
 * evaluator would otherwise read as zero.
 */
export function unboundSymbols(expressions: ExpressionItem[], defined: Set<string>): string[] {
  const found = new Set<string>();
  for (const e of expressions) {
    if (!e.visible) continue;
    for (const { text, bound } of formulasOf(e)) {
      try {
        for (const symbol of freeSymbols(parseExpression(text))) {
          if (!defined.has(symbol) && !bound.includes(symbol) && !(symbol in FUNCTIONS)) {
            found.add(symbol);
          }
        }
      } catch {
        /* an unparseable expression contributes no symbols */
      }
    }
  }
  return [...found].sort();
}

/** Reads "x,y" pairs separated by newlines or semicolons. */
export function parsePoints(source: string): [number, number][] {
  const out: [number, number][] = [];
  for (const chunk of source.split(/[;\n]+/)) {
    const parts = chunk.split(/[,\s]+/).map((p) => p.trim()).filter(Boolean);
    if (parts.length < 2) continue;
    const x = Number(parts[0]);
    const y = Number(parts[1]);
    if (Number.isFinite(x) && Number.isFinite(y)) out.push([x, y]);
  }
  return out;
}

function defaultLabel(expr: ExpressionItem, index: number): string {
  const source = expr.source.length > 22 ? `${expr.source.slice(0, 21)}…` : expr.source;
  switch (expr.kind) {
    case 'parametric':
      return `(${source}, …)`;
    case 'polar':
      return `r = ${source}`;
    case 'implicit':
      return `${source} = 0`;
    case 'inequality':
      return `${source} > 0`;
    case 'points':
      return `points ${index + 1}`;
    case 'sequence':
      return typeset(usesPrevious(expr.source) ? `u → ${source}` : `u = ${source}`);
    default:
      return `y = ${source}`;
  }
}

function trim(v: number, digits = 6): string {
  if (!Number.isFinite(v)) return String(v);
  return String(Number(v.toPrecision(digits)));
}
