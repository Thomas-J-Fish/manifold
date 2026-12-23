import { useMemo, useState } from 'react';
import { bridge } from '../core/bridge';
import { useStore } from '../core/store';
import { quantity, typeset } from '../core/expressions';
import { SERIES_COLOURS, type FittingConfig, type TabState } from '../core/types';
import {
  NONLINEAR_MODELS,
  confidenceBand,
  extremeLines,
  levenbergMarquardt,
  linearFit,
  parseDelimited,
  polynomialFit,
} from '../core/math/fitting';
import { correlation, extentOf, maxAbs, summarise } from '../core/math/stats';
import { toCsv } from '../core/serialize';
import { Plot2D } from '../components/plot/Plot2D';
import { usePlot2DRef } from '../components/shell/PlotContext';
import { AxesPanel } from '../components/panels/AxesPanel';
import { Formula } from '../components/inputs/MathField';
import {
  Button,
  Callout,
  Collapsible,
  Field,
  NumberField,
  Row,
  SegmentedControl,
  Select,
  Slider,
  Stat,
  StatList,
  Toggle,
  fmt,
  fmtP,
} from '../components/ui/controls';
import { IconUpload } from '../components/ui/Icons';
import { extremesOf, fitColumn, type FitResult } from './fitting';
import { axesOf } from '../plot/axes';
import type { Layer, PlotScene } from '../plot/scene';
import { withAlpha } from '../plot/scene';

const POINTS = '#38bdf8';
const FIT = '#8b7cf6';
const BAND = '#8b7cf6';
const RESIDUAL = '#fb7185';
const EXTREME = '#fbbf24';

/* The first set of readings keeps its blue, and the rest take the colours a
 * graph would give them, leaving out that blue and the purple of a fit. */
const MORE_COLOURS = SERIES_COLOURS.filter((c) => c !== POINTS && c !== FIT);
const moreColour = (i: number): string => MORE_COLOURS[i % MORE_COLOURS.length];

/* ------------------------------------------------------------------ compute */

function useFit(cfg: FittingConfig): FitResult {
  return useMemo(() => fitColumn(cfg, cfg.yColumn), [cfg]);
}

/** The other columns on the plot, each fitted on its own. */
function useMore(cfg: FittingConfig): { column: number; name: string; colour: string; result: FitResult }[] {
  return useMemo(
    () =>
      cfg.moreY
        .filter((column) => column !== cfg.yColumn && column !== cfg.xColumn && column < cfg.columns.length)
        .map((column, i) => ({
          column,
          name: typeset(cfg.columns[column]),
          colour: moreColour(i),
          result: fitColumn(cfg, column),
        })),
    [cfg],
  );
}

/* ------------------------------------------------------------------ panel */

export function FittingPanel({ tab }: { tab: TabState }) {
  const setFitting = useStore((s) => s.setFitting);
  const pushToast = useStore((s) => s.pushToast);
  const cfg = tab.fitting;
  const result = useFit(cfg);
  const more = useMore(cfg);
  const extremes = useMemo(() => extremesOf(cfg, result), [cfg, result]);
  const [pasted, setPasted] = useState('');

  /** Columns with a number in them somewhere; the rest are only words. */
  const measured = useMemo(
    () => cfg.columns.map((_, c) => c).filter((c) => cfg.rows.some((row) => typeof row[c] === 'number')),
    [cfg.columns, cfg.rows],
  );
  const spare = measured.filter((c) => c !== cfg.xColumn && c !== cfg.yColumn);

  const loadTable = (text: string, name: string) => {
    const table = parseDelimited(text);
    if (!table.rows.length || table.numericColumns.length < 2) {
      pushToast({
        kind: 'warn',
        message: 'That data needs at least two fully numeric columns.',
        detail: `Found ${table.columns.length} column${table.columns.length === 1 ? '' : 's'} and ${table.rows.length} row${table.rows.length === 1 ? '' : 's'}.`,
      });
      return;
    }
    setFitting({
      columns: table.columns,
      rows: table.rows,
      xColumn: table.numericColumns[0],
      yColumn: table.numericColumns[1],
      // These named columns of the table that has just gone.
      moreY: [],
      xErrorColumn: -1,
      yErrorColumn: -1,
      sourceName: name,
    });
    pushToast({ kind: 'success', message: `Loaded ${table.rows.length} rows from ${name}` });
  };

  const importFile = async () => {
    const file = await bridge().importText({ extensions: ['csv', 'tsv', 'txt'], typeName: 'Data' });
    if (file) loadTable(file.text, file.path.split(/[\\/]/).pop() ?? 'data');
  };

  const summary = useMemo(() => (result.ys.length ? summarise(result.ys) : null), [result.ys]);
  const corr = useMemo(
    () => (result.xs.length >= 4 ? correlation(result.xs, result.ys) : null),
    [result.xs, result.ys],
  );

  return (
    <>
      <Collapsible title="Data">
        <Button onClick={importFile}>
          <IconUpload size={13} /> Import a CSV file
        </Button>
        <Field label="…or paste it here" hint="Comma- or tab-separated, with or without a header row.">
          <textarea
            className="input-base h-20 resize-y font-mono text-2xs"
            value={pasted}
            placeholder={'x,y\n1,2.1\n2,3.9\n…'}
            onChange={(e) => setPasted(e.target.value)}
            onBlur={() => pasted.trim() && loadTable(pasted, 'pasted data')}
          />
        </Field>

        {cfg.columns.length > 0 && (
          <>
            <Row>
              <div className="flex-1">
                <span className="field-label">x column</span>
                <Select
                  value={String(cfg.xColumn)}
                  onChange={(v) => setFitting({ xColumn: Number(v) })}
                  options={cfg.columns.map((c, i) => ({ value: String(i), label: c }))}
                />
              </div>
              <div className="flex-1">
                <span className="field-label">y column</span>
                <Select
                  value={String(cfg.yColumn)}
                  onChange={(v) => setFitting({ yColumn: Number(v) })}
                  options={cfg.columns.map((c, i) => ({ value: String(i), label: c }))}
                />
              </div>
            </Row>
            <p className="text-2xs text-ink-faint">
              {result.xs.length} usable point{result.xs.length === 1 ? '' : 's'} from {cfg.rows.length} row
              {cfg.rows.length === 1 ? '' : 's'}
              {cfg.sourceName && ` · ${cfg.sourceName}`}
            </p>
            {spare.length > 0 && (
              <div>
                <span className="field-label">Also plot</span>
                {spare.map((c) => (
                  <Toggle
                    key={c}
                    label={typeset(cfg.columns[c])}
                    checked={cfg.moreY.includes(c)}
                    onChange={(on) => setFitting({ moreY: on ? [...cfg.moreY, c] : cfg.moreY.filter((m) => m !== c) })}
                  />
                ))}
              </div>
            )}
            <Field label="Plotted as">
              <Select
                value={cfg.pointShape}
                onChange={(pointShape) => setFitting({ pointShape })}
                options={[
                  { value: 'circle', label: 'Dots' },
                  { value: 'cross', label: 'Crosses' },
                ]}
              />
            </Field>
          </>
        )}

        {summary && corr && (
          <StatList>
            <Stat label="mean y" value={fmt(summary.mean)} />
            <Stat label="sd y" value={fmt(summary.sd)} />
            <Stat label="Pearson r" value={fmt(corr.r)} emphasis />
            <Stat label="p (r = 0)" value={fmtP(corr.pValue)} />
          </StatList>
        )}
      </Collapsible>

      <Collapsible title="Error bars" defaultOpen={false}>
        <ErrorChoice
          axis="y"
          cfg={cfg}
          columns={spare}
          column={cfg.yErrorColumn}
          fixed={cfg.yErrorFixed}
          onChange={(yErrorColumn, yErrorFixed) => setFitting({ yErrorColumn, yErrorFixed })}
        />
        <ErrorChoice
          axis="x"
          cfg={cfg}
          columns={spare}
          column={cfg.xErrorColumn}
          fixed={cfg.xErrorFixed}
          onChange={(xErrorColumn, xErrorFixed) => setFitting({ xErrorColumn, xErrorFixed })}
        />
        <Toggle
          label="Steepest and shallowest lines"
          hint="The two worst straight lines that still pass through every error bar. Half the difference between their gradients is the uncertainty in the gradient."
          checked={cfg.showExtremes}
          onChange={(showExtremes) => setFitting({ showExtremes })}
        />
        {cfg.showExtremes && <GradientUncertainty tab={tab} result={result} extremes={extremes} />}
      </Collapsible>

      <Collapsible title="Model">
        <SegmentedControl
          value={cfg.model}
          onChange={(model) => setFitting({ model })}
          options={[
            { value: 'linear', label: 'Linear' },
            { value: 'polynomial', label: 'Polynomial' },
            { value: 'nonlinear', label: 'Nonlinear' },
          ]}
        />

        {cfg.model === 'polynomial' && (
          <div>
            <div className="flex items-baseline justify-between">
              <span className="field-label">Degree</span>
              <span className="font-mono text-2xs text-ink">{Math.round(cfg.degree)}</span>
            </div>
            <Slider
              value={cfg.degree}
              min={1}
              max={10}
              step={1}
              onChange={(degree) => setFitting({ degree: Math.round(degree) })}
            />
            {cfg.degree >= 6 && (
              <Callout kind="warn">
                A degree-{Math.round(cfg.degree)} polynomial will follow the noise as happily as the signal.
                Watch the adjusted R² and the information criteria rather than R² alone.
              </Callout>
            )}
          </div>
        )}

        {cfg.model === 'nonlinear' && (
          <Field label="Family">
            <Select
              value={cfg.nonlinearId}
              onChange={(nonlinearId) => setFitting({ nonlinearId })}
              options={NONLINEAR_MODELS.map((m) => ({ value: m.id, label: m.name }))}
            />
          </Field>
        )}

        {result.latex && (
          <div className="overflow-x-auto rounded-md border border-edge bg-surface-1 px-2.5 py-2 text-center">
            <Formula latex={result.latex} display />
          </div>
        )}

        <Toggle label="Draw the fit" checked={cfg.showFit} onChange={(showFit) => setFitting({ showFit })} />
        <Toggle label="Residual panel" checked={cfg.showResiduals} onChange={(showResiduals) => setFitting({ showResiduals })} />
        <Toggle
          label="Confidence band"
          hint="Delta-method interval on the fitted curve — exact for the linear model, first-order otherwise."
          checked={cfg.showBand}
          onChange={(showBand) => setFitting({ showBand })}
        />
        {cfg.showBand && (
          <Field label="Confidence level">
            <NumberField
              value={cfg.confidence}
              min={0.5}
              max={0.9999}
              step={0.01}
              onChange={(confidence) => setFitting({ confidence })}
            />
          </Field>
        )}
      </Collapsible>

      <Collapsible title="Fit">
        {result.error && <Callout kind="warn">{result.error}</Callout>}
        {result.fit && (
          <>
            <div className="space-y-1">
              {result.fit.params.map((p, i) => (
                <div key={i} className="flex items-baseline justify-between gap-2 font-mono text-xs">
                  <span className="text-ink-faint">{result.fit!.paramNames[i]}</span>
                  <span className="flex-1 text-right text-ink">{fmt(p, 8)}</span>
                  {Number.isFinite(result.fit!.standardErrors[i]) && (
                    <span className="w-24 text-right text-ink-faint">± {fmt(result.fit!.standardErrors[i], 4)}</span>
                  )}
                </div>
              ))}
            </div>

            <StatList>
              <Stat label="R²" value={fmt(result.fit.r2, 6)} emphasis />
              <Stat label="Adjusted R²" value={fmt(result.fit.adjustedR2, 6)} />
              <Stat label="RMSE" value={fmt(result.fit.rmse)} />
              <Stat label="SSE" value={fmt(result.fit.sse)} />
              <Stat label="AIC" value={fmt(result.fit.aic, 6)} hint="Lower is better; comparable across models on the same data" />
              <Stat label="BIC" value={fmt(result.fit.bic, 6)} />
              <Stat label="Degrees of freedom" value={String(result.fit.dof)} />
              {result.fit.iterations !== undefined && <Stat label="Iterations" value={String(result.fit.iterations)} />}
            </StatList>

            {!result.fit.converged && cfg.model === 'nonlinear' && (
              <Callout kind="warn">
                Levenberg–Marquardt stopped without converging. Nonlinear fits depend on the starting guess —
                try a different family, or trim outliers that are dragging the search.
              </Callout>
            )}

            <Callout>
              R² measures how much of the variance the model accounts for, not whether the model is right.
              Look at the residual panel: a good fit leaves residuals scattered without pattern.
            </Callout>
          </>
        )}
        {more.map(({ column, name, colour, result: other }) => (
          <div key={column} className="border-t border-edge pt-2">
            <p className="mb-1 flex items-center gap-1.5 text-2xs text-ink-dim">
              <span className="h-2 w-2 rounded-full" style={{ background: colour }} />
              {name}
            </p>
            {other.fit ? (
              <StatList>
                {cfg.model !== 'polynomial' &&
                  other.fit.params.map((p, i) => (
                    <Stat key={other.fit!.paramNames[i]} label={other.fit!.paramNames[i]} value={fmt(p, 6)} />
                  ))}
                <Stat label="R²" value={fmt(other.fit.r2, 6)} />
              </StatList>
            ) : (
              <p className="text-2xs text-ink-faint">{other.error}</p>
            )}
          </div>
        ))}
      </Collapsible>

      <AxesPanel tab={tab} names={[cfg.columns[cfg.xColumn] ?? 'x', cfg.columns[cfg.yColumn] ?? 'y']} />
    </>
  );
}

/** Where one axis's error bars come from: a column, or one size for them all. */
function ErrorChoice({
  axis,
  cfg,
  columns,
  column,
  fixed,
  onChange,
}: {
  axis: 'x' | 'y';
  cfg: FittingConfig;
  columns: number[];
  column: number;
  fixed: number;
  onChange: (column: number, fixed: number) => void;
}) {
  return (
    <Row>
      <div className="flex-1">
        <span className="field-label">± {axis} from</span>
        <Select
          value={String(column)}
          onChange={(v) => onChange(Number(v), fixed)}
          options={[
            { value: '-1', label: 'One size for all' },
            ...columns.map((c) => ({ value: String(c), label: cfg.columns[c] })),
          ]}
        />
      </div>
      {column < 0 && (
        <div className="flex-1">
          <span className="field-label">Size (0 for none)</span>
          <NumberField value={fixed} min={0} step={0.1} onChange={(v) => onChange(column, v)} />
        </div>
      )}
    </Row>
  );
}

/** The gradient with its uncertainty, worked out the way it is by hand. */
function GradientUncertainty({
  tab,
  result,
  extremes,
}: {
  tab: TabState;
  result: FitResult;
  extremes: ReturnType<typeof extremeLines>;
}) {
  const cfg = tab.fitting;
  if (cfg.model !== 'linear') {
    return <Callout>Only a straight line has a steepest and a shallowest. Choose the linear model to see them.</Callout>;
  }
  if (!result.fit) return null;
  if (!result.ex.some((e) => e > 0) && !result.ey.some((e) => e > 0)) {
    return <Callout>These need error bars. Give them a size above.</Callout>;
  }
  if (!extremes) {
    return (
      <Callout kind="warn">
        No straight line passes through every error bar. Either the bars are too small, or the readings do not lie on a
        straight line.
      </Callout>
    );
  }
  const best = result.fit.params[1];
  const uncertainty = (extremes.greatest.slope - extremes.least.slope) / 2;
  const x = quantity(tab.axes.xName || (cfg.columns[cfg.xColumn] ?? '')).unit;
  const y = quantity(tab.axes.yName || (cfg.columns[cfg.yColumn] ?? '')).unit;
  const unit = x && y ? ` ${y} per ${x}` : '';
  const [steepest, shallowest] =
    Math.abs(extremes.greatest.slope) >= Math.abs(extremes.least.slope)
      ? [extremes.greatest, extremes.least]
      : [extremes.least, extremes.greatest];
  return (
    <StatList>
      <Stat label="Best gradient" value={`${fmt(best, 4)}${unit}`} />
      <Stat label="Steepest" value={fmt(steepest.slope, 4)} />
      <Stat label="Shallowest" value={fmt(shallowest.slope, 4)} />
      <Stat label="Uncertainty" value={`± ${fmt(uncertainty, 2)}`} emphasis />
      {best !== 0 && <Stat label="As a percentage" value={`± ${fmt((100 * uncertainty) / Math.abs(best), 2)}%`} />}
    </StatList>
  );
}

/* ------------------------------------------------------------------ surface */

export function FittingSurface({ tab }: { tab: TabState }) {
  const plotRef = usePlot2DRef();
  const cfg = tab.fitting;
  const result = useFit(cfg);
  const more = useMore(cfg);
  const extremes = useMemo(() => extremesOf(cfg, result), [cfg, result]);

  const bounds = useMemo(() => {
    if (!result.xs.length) return { xMin: -1, xMax: 1, yMin: -1, yMax: 1 };
    // Every set of readings, out to the ends of its error bars.
    const sets = [result, ...more.map((m) => m.result)];
    const { min: xMin, max: xMax } = extentOf(sets.flatMap((r) => r.xs.flatMap((x, i) => [x - r.ex[i], x + r.ex[i]])));
    const { min: yMin, max: yMax } = extentOf(sets.flatMap((r) => r.ys.flatMap((y, i) => [y - r.ey[i], y + r.ey[i]])));
    const padX = (xMax - xMin) * 0.08 + 1e-9;
    const padY = (yMax - yMin) * 0.12 + 1e-9;
    return { xMin: xMin - padX, xMax: xMax + padX, yMin: yMin - padY, yMax: yMax + padY };
  }, [result, more]);

  const scene = useMemo<PlotScene>(() => {
    const layers: Layer[] = [];
    const n = 300;
    const gridX = Array.from({ length: n }, (_, i) => bounds.xMin + ((bounds.xMax - bounds.xMin) * i) / (n - 1));
    // With several sets on the plot, a line belongs to the readings of its colour.
    const fitColour = more.length ? POINTS : FIT;
    const drawPoints = (r: FitResult, colour: string) => {
      if (r.ex.some((e) => e > 0) || r.ey.some((e) => e > 0)) {
        layers.push({ type: 'errorbars', xs: r.xs, ys: r.ys, ex: r.ex, ey: r.ey, colour: withAlpha(colour, 0.75) });
      }
      layers.push({
        type: 'points',
        xs: r.xs,
        ys: r.ys,
        colour,
        radius: cfg.pointSize,
        shape: cfg.pointShape,
        alpha: 0.9,
      });
    };

    for (const m of more) {
      if (cfg.showFit && m.result.fit) {
        const { fit, model } = m.result;
        layers.push({ type: 'polyline', xs: gridX, ys: gridX.map((x) => model(x, fit.params)), colour: m.colour, width: 1.8 });
      }
      drawPoints(m.result, m.colour);
    }

    if (extremes) {
      for (const { slope, intercept } of [extremes.greatest, extremes.least]) {
        layers.push({
          type: 'polyline',
          xs: [bounds.xMin, bounds.xMax],
          ys: [bounds.xMin, bounds.xMax].map((x) => intercept + slope * x),
          colour: EXTREME,
          width: 1.6,
          style: 'dashed',
        });
      }
    }

    if (result.fit && cfg.showFit) {

      if (cfg.showBand) {
        const band = confidenceBand(result.fit, result.model, gridX, cfg.confidence);
        if (band) {
          layers.push({
            type: 'band',
            xs: band.map((b) => b.x),
            lower: band.map((b) => b.lower),
            upper: band.map((b) => b.upper),
            colour: withAlpha(BAND, 0.16),
          });
        }
      }

      layers.push({
        type: 'polyline',
        xs: gridX,
        ys: gridX.map((x) => result.model(x, result.fit!.params)),
        colour: fitColour,
        width: 2.4,
      });
    }
    drawPoints(result, POINTS);

    const legend: PlotScene['legend'] = more.length
      ? [
          { label: typeset(cfg.columns[cfg.yColumn] ?? 'y'), colour: POINTS, dot: true },
          ...more.map((m) => ({ label: m.name, colour: m.colour, dot: true })),
        ]
      : result.fit
        ? [
            { label: `data (n = ${result.xs.length})`, colour: POINTS, dot: true },
            ...(cfg.showFit ? [{ label: `fit · R² = ${fmt(result.fit.r2, 5)}`, colour: FIT }] : []),
          ]
        : [];
    if (extremes) legend.push({ label: 'steepest and shallowest', colour: EXTREME, dashed: true });

    return {
      viewport: bounds,
      layers,
      showGrid: tab.showGrid,
      showMinorGrid: false,
      showAxes: false,
      xLabel: typeset(cfg.columns[cfg.xColumn] ?? 'x'),
      yLabel: typeset(cfg.columns[cfg.yColumn] ?? 'y'),
      legend: legend.length ? legend : undefined,
      caption: result.xs.length ? undefined : 'Import or paste some data to begin',
      ...axesOf(tab.axes),
    };
  }, [result, more, extremes, bounds, cfg, tab.showGrid, tab.axes]);

  const residualScene = useMemo<PlotScene | null>(() => {
    if (!cfg.showResiduals || !cfg.showFit || !result.fit) return null;
    const residuals = result.fit.residuals;
    const spread = Math.max(maxAbs(residuals), 1e-9) * 1.25;
    const sd = Math.sqrt(result.fit.sse / result.fit.dof);
    return {
      viewport: { xMin: bounds.xMin, xMax: bounds.xMax, yMin: -spread, yMax: spread },
      layers: [
        { type: 'hline', y: 0, colour: 'rgba(148,163,184,0.5)', style: 'solid', width: 1 },
        { type: 'hline', y: 2 * sd, colour: 'rgba(251,113,133,0.35)', style: 'dashed', width: 1, label: '+2σ' },
        { type: 'hline', y: -2 * sd, colour: 'rgba(251,113,133,0.35)', style: 'dashed', width: 1, label: '−2σ' },
        {
          type: 'segments',
          data: Float64Array.from(result.xs.flatMap((x, i) => [x, 0, x, residuals[i]])),
          colour: withAlpha(RESIDUAL, 0.4),
          width: 1,
        },
        { type: 'points', xs: result.xs, ys: Array.from(residuals), colour: RESIDUAL, radius: 2.6 },
      ],
      showGrid: true,
      showMinorGrid: false,
      showAxes: false,
      xLabel: cfg.columns[cfg.xColumn] ?? 'x',
      yLabel: 'residual',
      caption: 'Structure here means the model is missing something',
    };
  }, [cfg.showResiduals, cfg.showFit, cfg.columns, cfg.xColumn, result, bounds]);

  return (
    <div className="flex h-full flex-col">
      <div className="min-h-0 flex-[3]">
        {/* Static for the same reason as the Monte Carlo chart: the viewport is
            derived from the data, so a pan would dirty the document without
            moving anything. */}
        <Plot2D
          ref={plotRef}
          scene={scene}
          staticView
          showCrosshair={tab.showCrosshair}
          readout={(x, y) =>
            result.fit
              ? `x ${fmt(x, 5)}   y ${fmt(y, 5)}${cfg.showFit ? `\nfit ${fmt(result.model(x, result.fit.params), 5)}` : ''}`
              : null
          }
        />
      </div>
      {residualScene && (
        <div className="min-h-0 flex-1 border-t border-edge">
          <Plot2D scene={residualScene} staticView showCrosshair={false} />
        </div>
      )}
    </div>
  );
}

export function fittingCsv(tab: TabState): string | null {
  const cfg = tab.fitting;
  if (!cfg.rows.length) return null;
  // Export the data with the fitted values and residuals alongside, which is
  // what anyone exporting a regression actually wants.
  const xs: number[] = [];
  const ys: number[] = [];
  for (const row of cfg.rows) {
    const x = row[cfg.xColumn];
    const y = row[cfg.yColumn];
    if (typeof x === 'number' && typeof y === 'number') {
      xs.push(x);
      ys.push(y);
    }
  }
  if (xs.length < 3) return toCsv(cfg.columns, cfg.rows);

  let predict: (x: number) => number;
  if (cfg.model === 'linear') predict = linearFit(xs, ys).predict;
  else if (cfg.model === 'polynomial') predict = polynomialFit(xs, ys, Math.round(cfg.degree)).predict;
  else {
    const spec = NONLINEAR_MODELS.find((m) => m.id === cfg.nonlinearId) ?? NONLINEAR_MODELS[0];
    predict = levenbergMarquardt(xs, ys, spec.f, spec.initial(xs, ys), spec.paramNames).predict;
  }

  const headers = [cfg.columns[cfg.xColumn] ?? 'x', cfg.columns[cfg.yColumn] ?? 'y', 'fitted', 'residual'];
  const rows = xs.map((x, i) => [x, ys[i], predict(x), ys[i] - predict(x)]);
  return toCsv(headers, rows);
}
