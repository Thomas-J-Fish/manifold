import type { AnalyticResult } from '../../core/physics/analytic';
import type { ViewSpec } from '../../core/physics/views';
import { useStore } from '../../core/store';
import type { ViewedConfig } from '../../core/types';
import type { Layer } from '../../plot/scene';
import { useSettingsShown } from '../shell/SettingsContext';
import { Stat, StatList } from '../ui/controls';
import { AnalyticCard } from './AnalyticCard';
import { Dials } from './Dials';
import { ProbePlot, type Trace } from './ProbePlot';
import { TakenReadings, type Column } from './TakenReadings';
import { viewedDials } from './ViewedPanel';

export interface Reading {
  label: string;
  value: string;
}

export interface Chart {
  traces: Trace[];
  xLabel: string;
  xRange: [number, number];
  yRange?: [number, number];
  cursor: number | null;
}

/** Everything one view has to show at one moment: the drawing, and what goes beside it. */
export interface Picture {
  layers: Layer[];
  readings: Reading[];
  charts: Chart[];
  /** What could be written down now, and what the columns are. */
  columns: Column[];
  now: Record<string, number>;
}

/** For views with a drawing and readings and nothing else. */
export const NOTHING = { charts: [], columns: [], now: {} };

/**
 * What stands beside the picture in a mode made of views: the settings that were
 * pinned there, the readings, the charts, a table of readings taken by hand, and
 * the equations.
 */
export function useViewedInstruments<V extends string>({
  cfg,
  views,
  picture,
  onChange,
  explain,
  hidden,
}: {
  cfg: ViewedConfig<V>;
  views: ViewSpec<V>[];
  picture: Picture;
  onChange: (patch: Partial<ViewedConfig<V>>) => void;
  explain: () => AnalyticResult;
  hidden?: (key: string) => boolean;
}) {
  const commit = useStore((s) => s.commit);
  const settingsShown = useSettingsShown();
  const dials = viewedDials(cfg, views, hidden);
  const { columns } = picture;
  const edit = (patch: Partial<ViewedConfig<V>>) => {
    commit();
    onChange(patch);
  };
  if (!settingsShown && !picture.readings.length && !dials.length && !cfg.showEquations && !picture.charts.length) return null;
  return (
    <>
      <Dials
        dials={dials}
        onChange={(id, value) => edit({ values: { ...cfg.values, [id]: value } })}
        onPick={(id, value) => edit({ choices: { ...cfg.choices, [id]: value } })}
      />
      {picture.readings.length > 0 && (
        <div className="border-b border-edge px-3 py-2.5">
          <StatList>
            {picture.readings.map((r) => (
              <Stat key={r.label} label={r.label} value={r.value} />
            ))}
          </StatList>
        </div>
      )}
      {picture.charts.map((c) => (
        <ProbePlot key={c.traces.map((trace) => trace.id).join(' ')} traces={c.traces} xLabel={c.xLabel} xRange={c.xRange} yRange={c.yRange} cursorTime={c.cursor} height={picture.charts.length > 1 ? 185 : 230} />
      ))}
      {columns.length > 0 && (
        <TakenReadings
          columns={columns}
          rows={cfg.taken}
          across={columns.some((c) => c.id === cfg.across) ? cfg.across : columns[0].id}
          up={columns.some((c) => c.id === cfg.up) ? cfg.up : columns[columns.length - 1].id}
          onAxes={(axes) => onChange({ ...(axes.across ? { across: axes.across } : {}), ...(axes.up ? { up: axes.up } : {}) } as Partial<ViewedConfig<V>>)}
          onTake={() => edit({ taken: [...cfg.taken, Object.fromEntries(columns.map((c) => [c.id, picture.now[c.id]]))] })}
          onRemove={(index) => edit({ taken: cfg.taken.filter((_, i) => i !== index) })}
          onClear={() => edit({ taken: [] })}
        />
      )}
      {cfg.showEquations && <AnalyticCard result={explain()} />}
    </>
  );
}
