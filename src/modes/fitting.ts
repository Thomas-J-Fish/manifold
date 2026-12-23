/* What the Data mode works out from its table, apart from drawing it.
 *
 * Kept away from the React component for the same reason as graphing.ts: these
 * are numbers a student will copy down, so they are tested as numbers.
 */

import { fmt } from '../components/ui/controls';
import {
  NONLINEAR_MODELS,
  extremeLines,
  levenbergMarquardt,
  linearFit,
  polynomialFit,
  type FitDiagnostics,
} from '../core/math/fitting';
import { extentOf } from '../core/math/stats';
import type { FittingConfig } from '../core/types';

export interface FitResult {
  fit: (FitDiagnostics & { predict: (x: number) => number }) | null;
  model: (x: number, p: readonly number[]) => number;
  xs: number[];
  ys: number[];
  /** Half the length of each point's error bars; zero where it has none. */
  ex: number[];
  ey: number[];
  error: string | null;
  latex: string;
}

/** One column's readings and its fit. The error column belongs to the main
 *  one, because it was measured with it; a fixed size goes for them all. */
export function fitColumn(cfg: FittingConfig, column: number): FitResult {
  const xs: number[] = [];
  const ys: number[] = [];
  const ex: number[] = [];
  const ey: number[] = [];
  const size = (row: (number | string)[], from: number, fixed: number): number => {
    const v = from >= 0 ? row[from] : fixed;
    return typeof v === 'number' && Number.isFinite(v) ? Math.abs(v) : 0;
  };
  for (const row of cfg.rows) {
    const x = row[cfg.xColumn];
    const y = row[column];
    if (typeof x === 'number' && typeof y === 'number' && Number.isFinite(x) && Number.isFinite(y)) {
      xs.push(x);
      ys.push(y);
      ex.push(size(row, cfg.xErrorColumn, cfg.xErrorFixed));
      ey.push(size(row, column === cfg.yColumn ? cfg.yErrorColumn : -1, cfg.yErrorFixed));
    }
  }
  return { ...fitReadings(cfg, xs, ys), ex, ey };
}

/** The steepest and shallowest lines the error bars allow, when they are wanted. */
export function extremesOf(cfg: FittingConfig, result: FitResult): ReturnType<typeof extremeLines> {
  if (!cfg.showExtremes || cfg.model !== 'linear' || !result.fit) return null;
  return extremeLines(result.xs, result.ys, result.ex, result.ey);
}

function fitReadings(cfg: FittingConfig, xs: number[], ys: number[]): Omit<FitResult, 'ex' | 'ey'> {
  if (xs.length < 3) {
    return {
      fit: null,
      model: () => NaN,
      xs,
      ys,
      error: xs.length ? 'At least three points are needed to fit anything.' : null,
      latex: '',
    };
  }

  try {
    if (cfg.model === 'linear') {
      const fit = linearFit(xs, ys);
      return {
        fit,
        model: (x: number, p: readonly number[]) => p[0] + p[1] * x,
        xs,
        ys,
        error: null,
        latex: `y = ${fmt(fit.slope, 5)}x ${fit.intercept >= 0 ? '+' : '-'} ${fmt(Math.abs(fit.intercept), 5)}`,
      };
    }
    if (cfg.model === 'polynomial') {
      const degree = Math.max(1, Math.min(Math.round(cfg.degree), 10));
      const fit = polynomialFit(xs, ys, degree);
      return {
        fit,
        // The polynomial's parameters live in a centred and scaled basis, so
        // the covariance-based confidence band has to use the same mapping.
        // The centring is computed once, outside the closure: it is a
        // property of the data, and recomputing it per evaluation made every
        // confidence-band point an O(n) operation.
        model: ((): ((x: number, p: readonly number[]) => number) => {
          const { min: xMin, max: xMax } = extentOf(xs);
          const mid = (xMin + xMax) / 2;
          const half = (xMax - xMin) / 2 || 1;
          return (x: number, p: readonly number[]) => {
            const t = (x - mid) / half;
            let acc = 0;
            for (let k = p.length - 1; k >= 0; k--) acc = acc * t + p[k];
            return acc;
          };
        })(),
        xs,
        ys,
        error: null,
        latex: `y = \\sum_{k=0}^{${degree}} c_k\\,u^k, \\quad u = \\frac{x - \\bar{x}}{\\Delta x/2}`,
      };
    }

    const spec = NONLINEAR_MODELS.find((m) => m.id === cfg.nonlinearId) ?? NONLINEAR_MODELS[0];
    const fit = levenbergMarquardt(xs, ys, spec.f, spec.initial(xs, ys), spec.paramNames);
    return { fit, model: spec.f, xs, ys, error: null, latex: spec.latex };
  } catch (err) {
    return { fit: null, model: () => NaN, xs, ys, error: String(err), latex: '' };
  }
}
