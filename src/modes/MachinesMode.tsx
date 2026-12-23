import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useStore } from '../core/store';
import type { Dial, MachinesConfig, TabState, Viewport } from '../core/types';
import {
  at,
  coilNumbers,
  contact,
  gridNumbers,
  MACHINE_BY_VIEW,
  machineDial,
  MACHINES,
  PLAYING,
  reader,
  runMachine,
  settingKey,
  settingsShown,
  speakerNumbers,
  transformerNumbers,
  wireState,
  type MachineRun,
  type MachineView,
} from '../core/physics/machines';
import type { AnalyticResult } from '../core/physics/analytic';
import { Plot2D } from '../components/plot/Plot2D';
import { usePlot2DRef } from '../components/shell/PlotContext';
import { useSettingsShown } from '../components/shell/SettingsContext';
import { AnalyticCard } from '../components/sandbox/AnalyticCard';
import { Dials, type DialView } from '../components/sandbox/Dials';
import { groupByUnit, ProbePlot, type Trace } from '../components/sandbox/ProbePlot';
import { SandboxLayout } from '../components/sandbox/SandboxLayout';
import { dialView, SettingFields } from '../components/sandbox/SettingFields';
import { useSquareScales } from '../components/sandbox/useSquareScales';
import { Callout, Collapsible, Field, SegmentedControl, Select, Slider, Stat, StatList, Toggle } from '../components/ui/controls';
import type { Layer, PlotScene } from '../plot/scene';
import { toCsv } from '../core/serialize';
import { threeFigures, written } from './circuitUnits';
import { AIR_SCALE, drawCoil, drawGrid, drawInduction, drawSpeaker, drawTransformer, drawWire } from './machineDrawing';

/* Motors, generators, transformers and what is made from them.
 *
 * The left half is the machine and the right half is its numbers and a chart.
 * What each machine does is all in core/physics/machines.ts, and how each looks
 * is all in machineDrawing.ts; this joins the two to the clock and the panel.
 */

const FRAME: Record<MachineView, Viewport> = {
  wire: { xMin: -7.5, xMax: 7.5, yMin: -6.6, yMax: 7.6 },
  coil: { xMin: -6.7, xMax: 6.9, yMin: -6.9, yMax: 5 },
  induce: { xMin: -14.8, xMax: 5.2, yMin: -6, yMax: 3.8 },
  speaker: { xMin: -8.6, xMax: 14.4, yMin: -5.9, yMax: 5.9 },
  transformer: { xMin: -8.2, xMax: 8.6, yMin: -4.6, yMax: 4.6 },
  grid: { xMin: -13.9, xMax: 14.3, yMin: -4, yMax: 5.2 },
};

/** Seen from an angle by default; from the end, a coil is a line between a dot and a cross. */
const ANGLES = { angled: { yaw: 20, pitch: 27 }, end: { yaw: 0, pitch: 0 } };
const turnable = (view: MachineView) => view === 'coil' || view === 'wire';

const largest = (run: MachineRun | null, id: string): number => {
  let most = 0;
  for (const v of run?.series.find((s) => s.id === id)?.values ?? []) most = Math.max(most, Math.abs(v));
  return most;
};

interface Reading {
  label: string;
  value: string;
}

// ------------------------------------------------------------------ surface

export function MachinesSurface({ tab }: { tab: TabState }) {
  const cfg = tab.machines;
  const t = tab.timeline.t;
  const setMachines = useStore((s) => s.setMachines);
  const setViewport = useStore((s) => s.setViewport);
  const fitViewport = useStore((s) => s.fitViewport);
  const commit = useStore((s) => s.commit);
  const plotRef = usePlot2DRef();
  const panelOpen = useSettingsShown();
  const turning = useRef<{ px: number; py: number; yaw: number; pitch: number } | null>(null);

  const seconds = Math.max(1e-6, tab.timeline.tMax);
  const run = useMemo(() => runMachine(cfg, seconds), [cfg.view, cfg.values, cfg.choices, seconds]); // eslint-disable-line react-hooks/exhaustive-deps
  const averages = useMemo(() => (cfg.view === 'transformer' ? transformerNumbers(cfg) : null), [cfg.view, cfg.values, cfg.choices]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    fitViewport(FRAME[cfg.view]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cfg.view, tab.id]);
  useSquareScales(plotRef, tab.viewport, true, 'contain');

  const layers = useMemo((): Layer[] => {
    const { n, is } = reader(cfg);
    const seen = { yaw: cfg.yaw, pitch: cfg.pitch };
    const show = { field: cfg.showField, forces: cfg.showForces, current: cfg.showCurrent, names: cfg.showNames };
    const now = (id: string) => (run ? at(run, id, t) : 0);
    const share = (id: string) => {
      const most = largest(run, id);
      return most > 1e-12 ? now(id) / most : 0;
    };
    switch (cfg.view) {
      case 'wire':
        return drawWire(wireState(cfg), { length: n('length'), angle: n('angle'), current: n('current'), field: n('field') }, seen, show);
      case 'coil': {
        const angle = now('angle');
        const split = is('contacts', 'split');
        const motor = is('drive', 'motor');
        const joined = contact(split, angle);
        const most = motor ? Math.abs(n('voltage')) / n('resistance') : largest(run, 'current');
        // A generator's current runs the way that holds the coil back.
        const inCoil = motor ? now('current') : -joined * now('current');
        return drawCoil(
          {
            angle,
            width: n('width'),
            length: n('length'),
            split,
            motor,
            current: most > 1e-12 ? Math.max(-1, Math.min(1, inCoil / most)) : 0,
            volts: motor ? n('voltage') : share('output'),
            gap: joined === 0,
          },
          seen,
          show,
        );
      }
      case 'induce': {
        const electro = is('source', 'electromagnet');
        return drawInduction(
          {
            magnet: now('place'),
            electromagnet: electro,
            north: is('leading', 'north'),
            closed: is('circuit', 'closed'),
            current: share('current'),
            volts: share('voltage'),
            push: share('push'),
            drive: electro && n('supply') !== 0 ? Math.sign(n('supply')) * Math.abs(share('flux')) : 0,
          },
          show,
        );
      }
      case 'speaker': {
        const { reach, lag } = speakerNumbers(cfg);
        const w = 2 * Math.PI * n('frequency');
        const speaker = is('job', 'speaker');
        return drawSpeaker(
          {
            speaker,
            moved: now('moved'),
            reach: 1e6 * reach,
            phase: w * t - lag,
            frequency: n('frequency'),
            current: speaker ? share('current') : share('voltage'),
            push: speaker ? share('force') : 0,
          },
          show,
        );
      }
      case 'transformer': {
        const load = n('load');
        const usual = (12 * 200) / 400;
        return drawTransformer(
          {
            primary: n('primary'),
            secondary: n('secondary'),
            dc: is('supply', 'dc'),
            flux: share('flux'),
            first: is('supply', 'dc') ? Math.min(1, Math.abs(now('first')) / 5) : share('first'),
            second: share('second'),
            // Bright at the power it has as the scene is first set up.
            glow: is('supply', 'dc') ? Math.min(1, now('out') ** 2 / load / 3) : Math.min(1.4, (averages?.powerOut ?? 0) / ((usual * usual) / 12)),
            numbers: averages!,
          },
          show,
        );
      }
      default:
        return drawGrid({ numbers: gridNumbers(cfg), generated: n('generated'), t }, show);
    }
  }, [cfg, run, averages, t]);

  const scene: PlotScene = { viewport: tab.viewport, layers, showGrid: false, showMinorGrid: false, showAxes: false, ticksX: [], ticksY: [] };

  // ---- turning the model round
  const onPointerDown = useCallback(
    (e: { px: number; py: number; button: number }): boolean => {
      if (e.button !== 0 || !turnable(cfg.view)) return false;
      turning.current = { px: e.px, py: e.py, yaw: cfg.yaw, pitch: cfg.pitch };
      return true;
    },
    [cfg.view, cfg.yaw, cfg.pitch],
  );
  const onPointerMove = useCallback(
    (e: { px: number; py: number }) => {
      const from = turning.current;
      if (!from) return;
      setMachines({ yaw: Math.max(-80, Math.min(80, from.yaw - (e.px - from.px) * 0.4)), pitch: Math.max(-10, Math.min(85, from.pitch + (e.py - from.py) * 0.4)) });
    },
    [setMachines],
  );
  const onPointerUp = useCallback(() => {
    turning.current = null;
  }, []);

  // ---- charts
  const upTo = run ? Math.min(run.times.length - 1, Math.max(1, Math.round((t / seconds) * (run.times.length - 1)))) : 0;
  const milli = seconds < 0.5;
  const charts = useMemo(() => {
    if (!run) return [];
    const wanted = run.series.filter((s) => cfg.charted.includes(settingKey(cfg.view, s.id)));
    return groupByUnit(
      wanted.map((s): Trace => ({ id: s.id, label: s.label, unit: s.unit, colour: s.colour, xs: run.times, ys: s.values })),
    ).map((group) => {
      let low = 0;
      let high = 0;
      for (const trace of group) {
        for (const v of trace.ys) {
          low = Math.min(low, v);
          high = Math.max(high, v);
        }
      }
      return { group, range: (high - low > 1e-9 ? [low, high] : [-1, 1]) as [number, number] };
    });
  }, [run, cfg.charted, cfg.view]);
  const swept = useMemo(() => sweep(cfg), [cfg.view, cfg.values, cfg.choices]); // eslint-disable-line react-hooks/exhaustive-deps

  const dials = cfg.dials.flatMap((dial): DialView[] => {
    const found = machineDial(cfg, dial.id);
    return found ? [dialView(dial, found.spec, found.value)] : [];
  });
  const readings = readingsOf(cfg, run, averages, t);

  return (
    <SandboxLayout
      storageKey="machines"
      canvas={
        <div className="relative h-full w-full">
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
          {turnable(cfg.view) && (
            <div className="absolute left-2 top-2 flex items-center gap-1.5" data-testid="machine-angle">
              <div className="w-44">
                <SegmentedControl
                  value={cfg.yaw === 0 && cfg.pitch === 0 ? 'end' : 'angled'}
                  onChange={(which) => setMachines(ANGLES[which])}
                  options={[
                    { value: 'angled', label: 'At an angle' },
                    { value: 'end', label: 'End on' },
                  ]}
                />
              </div>
              {panelOpen && <span className="text-2xs text-ink-faint">or drag it round</span>}
            </div>
          )}
        </div>
      }
      instruments={
        <>
          <Dials
            dials={dials}
            onChange={(id, value) => {
              const next = machineDial(cfg, id)?.set(value);
              if (!next) return;
              commit();
              setMachines({ values: next });
            }}
          />
          <div className="border-b border-edge px-3 py-2.5">
            <StatList>
              {readings.map((r) => (
                <Stat key={r.label} label={r.label} value={r.value} />
              ))}
            </StatList>
          </div>
          {charts.map(({ group, range }) => {
            // Only as far as the clock has got; the axes hold for the whole run.
            const scale = milli ? 1000 : 1;
            return (
              <ProbePlot
                key={group.map((x) => x.id).join('|')}
                traces={group.map((x) => ({ ...x, xs: x.xs.slice(0, upTo + 1).map((v) => v * scale), ys: x.ys.slice(0, upTo + 1) }))}
                xLabel={milli ? 't (ms)' : 't (s)'}
                xRange={[0, seconds * scale]}
                yRange={range}
                cursorTime={t * scale}
                height={Math.max(140, Math.round(330 / charts.length))}
              />
            );
          })}
          {swept && (
            <ProbePlot
              traces={[{ id: 'swept', label: '', unit: swept.up, colour: swept.colour, xs: swept.xs, ys: swept.ys }]}
              xLabel={swept.across}
              xRange={[swept.xs[0], swept.xs[swept.xs.length - 1]]}
              cursorTime={swept.now}
              height={230}
            />
          )}
          {cfg.showEquations && <AnalyticCard result={explain(cfg)} />}
        </>
      }
    />
  );
}

/** For a machine at rest, how its main reading depends on its main setting. */
function sweep(cfg: MachinesConfig): { xs: Float64Array; ys: Float64Array; across: string; up: string; now: number; colour: string } | null {
  const along = (key: string, from: number, to: number, f: (values: Record<string, number>) => number) => {
    const xs = Float64Array.from({ length: 121 }, (_, i) => from + (i / 120) * (to - from));
    return { xs, ys: xs.map((x) => f({ ...cfg.values, [settingKey(cfg.view, key)]: x })), now: reader(cfg).n(key) };
  };
  if (cfg.view === 'wire') {
    return { ...along('current', 0, 10, (values) => 1000 * Math.abs(wireState({ ...cfg, values }).force)), across: 'Current (A)', up: 'Force (mN)', colour: '#34d399' };
  }
  if (cfg.view === 'grid') {
    const possible = (values: Record<string, number>) => {
      const g = gridNumbers({ ...cfg, values });
      return g.impossible ? NaN : g.wasted;
    };
    return { ...along('line', 25, 400, possible), across: 'Sent at (kV)', up: 'Wasted in the cables (MW)', colour: '#fb7185' };
  }
  return null;
}

function readingsOf(cfg: MachinesConfig, run: MachineRun | null, averages: ReturnType<typeof transformerNumbers> | null, t: number): Reading[] {
  const { n, is } = reader(cfg);
  const now = (id: string) => (run ? at(run, id, t) : 0);
  const say = (value: number, unit: string) => written(value, { unit });
  switch (cfg.view) {
    case 'wire': {
      const w = wireState(cfg);
      return [
        { label: 'Push on the wire', value: say(Math.abs(w.force), 'N') },
        { label: 'Weight of the wire', value: say(w.weight, 'N') },
        { label: 'Hangs at', value: `${threeFigures(Math.abs((w.swing * 180) / Math.PI))}° to the ${w.force > 0 ? 'right' : 'left'}` },
      ];
    }
    case 'coil': {
      const { linkage } = coilNumbers(cfg);
      if (is('drive', 'motor')) {
        return [
          { label: 'Speed', value: `${Math.abs(now('speed')).toFixed(1)} turns a second` },
          { label: 'Current in the coil', value: say(now('current'), 'A') },
          { label: 'Turning effect', value: say(now('turning') / 1000, 'N m') },
        ];
      }
      return [
        { label: 'Voltage out', value: say(now('output'), 'V') },
        { label: 'Greatest voltage', value: say(linkage * 2 * Math.PI * Math.abs(n('speed')), 'V') },
        { label: is('contacts', 'slip') ? 'Frequency' : 'Pulses', value: is('contacts', 'slip') ? `${threeFigures(Math.abs(n('speed')))} Hz` : `${threeFigures(2 * Math.abs(n('speed')))} a second` },
      ];
    }
    case 'induce':
      return [
        { label: 'Voltage across the coil', value: say(now('voltage') / 1000, 'V') },
        { label: 'Current', value: say(now('current') / 1000, 'A') },
        ...(is('source', 'magnet') ? [{ label: 'Push on the magnet', value: Math.abs(now('push')) > 1e-3 ? `${say(Math.abs(now('push')) / 1000, 'N')} to the ${now('push') > 0 ? 'right' : 'left'}` : '0 N' }] : []),
        { label: 'Greatest voltage', value: say(largest(run, 'voltage') / 1000, 'V') },
      ];
    case 'speaker': {
      const s = speakerNumbers(cfg);
      return is('job', 'speaker')
        ? [
            { label: 'Greatest force on the coil', value: say(s.factor * n('current'), 'N') },
            { label: 'Cone moves each way by', value: say(s.reach, 'm') },
            { label: 'Frequency of the sound', value: `${n('frequency')} Hz` },
          ]
        : [
            { label: 'Cone moves each way by', value: say(s.reach, 'm') },
            { label: 'Greatest voltage', value: say(largest(run, 'voltage') / 1000, 'V') },
            { label: 'Frequency of the voltage', value: `${n('frequency')} Hz` },
          ];
    }
    case 'transformer': {
      const a = averages;
      if (!a) return [];
      const dc = is('supply', 'dc');
      return [
        { label: 'Turns, secondary to primary', value: `${threeFigures(n('secondary') / n('primary'))} to 1` },
        { label: 'Voltage in', value: say(a.voltsIn, 'V') },
        { label: 'Voltage out', value: dc && a.voltsOut < 1e-3 ? '0 V' : say(a.voltsOut, 'V') },
        { label: 'Current in', value: say(a.ampsIn, 'A') },
        { label: 'Current out', value: dc && a.ampsOut < 1e-3 ? '0 A' : say(a.ampsOut, 'A') },
        { label: 'Power in', value: say(a.powerIn, 'W') },
        { label: 'Power out', value: dc && a.powerOut < 1e-3 ? '0 W' : say(a.powerOut, 'W') },
      ];
    }
    default: {
      const g = gridNumbers(cfg);
      if (g.impossible) return [{ label: 'At this voltage', value: 'the cables cannot do it' }];
      return [
        { label: 'Current in the cables', value: say(g.amps, 'A') },
        { label: 'Wasted in the cables', value: `${threeFigures(g.wasted)} MW` },
        { label: 'Share of the power wasted', value: `${threeFigures((100 * g.wasted) / g.generated)}%` },
        { label: 'Reaching the town', value: `${threeFigures(g.delivered)} MW` },
        { label: 'Step-up turns ratio', value: `1 to ${threeFigures(g.stepUp)}` },
        { label: 'Step-down turns ratio', value: `${Math.round(g.stepDown).toLocaleString('en-GB')} to 1` },
      ];
    }
  }
}

function explain(cfg: MachinesConfig): AnalyticResult {
  const { is } = reader(cfg);
  const plain = { quantities: [], overlay: null };
  switch (cfg.view) {
    case 'wire':
      return {
        ...plain,
        title: 'The motor effect',
        equations: [String.raw`F = BIl\sin\theta`, String.raw`\tan(\text{swing}) = \frac{BIl}{mg}`],
        caveat: 'The field is taken as even between the poles and nothing outside them. Real fields bulge at the edges, so a little more of the wire is pushed than its length between the poles.',
      };
    case 'coil':
      return is('drive', 'motor')
        ? {
            ...plain,
            title: 'The motor',
            equations: [String.raw`\text{turning effect} = NIBA\cos\alpha`, String.raw`I = \frac{V - NBA\omega\cos\alpha}{R}`],
            caveat:
              'As it speeds up the coil also acts as a generator, against the battery, so the current falls. The coil has the inertia of a small flywheel and its own inductance is left out, as is any curving of the poles.',
          }
        : {
            ...plain,
            title: 'The generator',
            equations: [String.raw`\Phi = NBA\sin\alpha,\qquad V = NBA\omega\cos\alpha`],
            caveat: 'The voltage is greatest as the coil lies along the field, cutting straight across it, and nothing as it stands across. It is steady-handed: the speed is held whatever current is drawn.',
          };
    case 'induce':
      return {
        ...plain,
        title: 'Induction',
        equations: [String.raw`V = -N\frac{\Delta\Phi}{\Delta t}`, String.raw`\text{push} \times \text{speed} = I^2R`],
        caveat: 'The flux is worked out for a thin magnet on the line through the coil. The minus sign is the current always opposing what makes it: the coil turns a like pole towards a magnet coming in, and an unlike one towards a magnet leaving.',
      };
    case 'speaker':
      return {
        ...plain,
        title: is('job', 'speaker') ? 'Current into sound' : 'Sound into current',
        equations: is('job', 'speaker') ? [String.raw`F = BIl`, String.raw`m\ddot x + c\dot x + kx = BIl`] : [String.raw`V = Blv`],
        caveat: `Slowed down five hundred times and more. The cone’s movement is drawn far larger than it is, and the air is drawn ${AIR_SCALE} times smaller, so the wavelength changes with frequency as it should.`,
      };
    case 'transformer':
      return {
        ...plain,
        title: 'The transformer',
        equations: [String.raw`\frac{V_s}{V_p} \approx \frac{N_s}{N_p},\qquad V_sI_s \approx V_pI_p`, String.raw`V = IR + N\frac{\Delta\Phi}{\Delta t}\ \text{in each winding}`],
        caveat: is('supply', 'dc')
          ? 'With a steady supply the field stops changing as soon as it has built up, so there is one short pulse and then nothing. Nothing but the wire’s own resistance then limits the first current, and a real coil would get very hot.'
          : 'Both windings share all of the flux. Heating in the core and flux that leaks past it are left out, so what is lost here is lost in the wire.',
      };
    default:
      return {
        ...plain,
        title: 'Why the voltage is so high',
        equations: [String.raw`P = VI \;\Rightarrow\; I = \frac{P}{V},\qquad P_{\text{wasted}} = I^2R`],
        caveat: 'The transformers are taken as perfect, and the town as taking the power it needs whatever voltage arrives. Below a certain voltage the cables lose so much that no current will do.',
      };
  }
}

// ------------------------------------------------------------------ panel

export function MachinesPanel({ tab }: { tab: TabState }) {
  const cfg = tab.machines;
  const setMachines = useStore((s) => s.setMachines);
  const patchActive = useStore((s) => s.patchActive);
  const commit = useStore((s) => s.commit);
  const spec = MACHINE_BY_VIEW.get(cfg.view)!;
  const { is } = reader(cfg);

  const run = useMemo(() => runMachine(cfg, 0.01), [cfg.view, cfg.choices]); // eslint-disable-line react-hooks/exhaustive-deps
  const edit = (patch: Partial<MachinesConfig>) => {
    commit();
    setMachines(patch);
    if (tab.timeline.t > 0) patchActive({ timeline: { ...tab.timeline, t: 0 } });
  };

  return (
    <>
      <Collapsible title="Machine">
        <Select
          value={cfg.view}
          options={MACHINES.map((m) => ({ value: m.view, label: m.name }))}
          onChange={(view) => {
            commit();
            setMachines({ view: view as MachineView });
            const { seconds, speed } = PLAYING[view as MachineView];
            patchActive({ timeline: { ...tab.timeline, t: 0, playing: false, tMax: seconds, speed } });
          }}
        />
        <Callout>{spec.blurb}</Callout>
        {spec.choices
          .filter((c) => !(cfg.view === 'induce' && c.key === 'motion' && is('source', 'electromagnet')))
          .map((c) => {
            const id = settingKey(cfg.view, c.key);
            const value = cfg.choices[id] ?? c.default;
            const pick = (next: string) => edit({ choices: { ...cfg.choices, [id]: next } });
            return (
              <Field key={id} label={c.label} hint={c.hint}>
                {c.options.length > 2 ? <Select value={value} options={c.options} onChange={pick} /> : <SegmentedControl value={value} options={c.options} onChange={pick} />}
              </Field>
            );
          })}
      </Collapsible>

      <Collapsible title="Settings">
        <SettingFields
          specs={settingsShown(cfg)}
          idOf={(v) => settingKey(cfg.view, v.key)}
          valueOf={(v) => cfg.values[settingKey(cfg.view, v.key)] ?? v.default}
          onChange={(v, value) => edit({ values: { ...cfg.values, [settingKey(cfg.view, v.key)]: value } })}
          dials={cfg.dials}
          onDials={(dials: Dial[]) => {
            commit();
            setMachines({ dials });
          }}
        />
      </Collapsible>

      {run && (
        <Collapsible title="Chart">
          {run.series.map((s) => {
            const id = settingKey(cfg.view, s.id);
            return (
              <Toggle
                key={id}
                label={s.label}
                checked={cfg.charted.includes(id)}
                onChange={(on) => setMachines({ charted: on ? [...cfg.charted, id] : cfg.charted.filter((x) => x !== id) })}
              />
            );
          })}
        </Collapsible>
      )}

      <Collapsible title="Display">
        {cfg.view !== 'grid' && cfg.view !== 'induce' && <Toggle label="Field" checked={cfg.showField} onChange={(showField) => setMachines({ showField })} />}
        <Toggle label="Which way the current goes" checked={cfg.showCurrent} onChange={(showCurrent) => setMachines({ showCurrent })} />
        {cfg.view !== 'grid' && cfg.view !== 'transformer' && <Toggle label="Pushes" checked={cfg.showForces} onChange={(showForces) => setMachines({ showForces })} />}
        <Toggle label="Names" checked={cfg.showNames} onChange={(showNames) => setMachines({ showNames })} />
        <Toggle label="Governing equations" checked={cfg.showEquations} onChange={(showEquations) => setMachines({ showEquations })} />
        {turnable(cfg.view) && (
          <>
            <Field label="Seen from this far round">
              <Slider value={cfg.yaw} min={-80} max={80} step={1} onChange={(yaw) => setMachines({ yaw })} />
            </Field>
            <Field label="And this far up">
              <Slider value={cfg.pitch} min={-10} max={85} step={1} onChange={(pitch) => setMachines({ pitch })} />
            </Field>
          </>
        )}
      </Collapsible>
    </>
  );
}

// ------------------------------------------------------------------ export

export function machinesCsv(tab: TabState): string | null {
  const cfg = tab.machines;
  const run = runMachine(cfg, Math.max(1e-6, tab.timeline.tMax));
  if (run) {
    return toCsv(
      ['t (s)', ...run.series.map((s) => `${s.label} (${s.unit})`)],
      Array.from(run.times, (t, i) => [t, ...run.series.map((s) => s.values[i])]),
    );
  }
  const swept = sweep(cfg);
  return swept ? toCsv([swept.across, swept.up], Array.from(swept.xs, (x, i) => [x, swept.ys[i]])) : null;
}
