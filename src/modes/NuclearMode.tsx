import { useEffect, useMemo, useRef } from 'react';
import { useStore } from '../core/store';
import type { NuclearConfig, TabState, Viewport } from '../core/types';
import { Rng } from '../core/math/random';
import { ELEMENTS } from '../core/chemistry/elements';
import { extendChain, PER_SPLIT, rewindChain, startChain, TICK, type ChainRun, type Pile } from '../core/physics/chain';
import { daughterOf, decayTimes, describeAtom, EMITTED, jump, NUCLIDE_BY_ID, NUCLIDES, nucleusRadius, stillThere, symbolOf, URANIUM_SERIES } from '../core/physics/nuclei';
import { BACKGROUND, countRate, counts, SOURCE_BY_KIND, transmission, type Absorber, type Bench, type RayKind } from '../core/physics/radiation';
import { beyond, closest, deflection, foilAngle, pathPast } from '../core/physics/rutherford';
import { NUCLEAR_VIEWS, type NuclearView } from '../core/physics/nuclearViews';
import type { AnalyticResult } from '../core/physics/analytic';
import { Plot2D } from '../components/plot/Plot2D';
import { usePlot2DRef } from '../components/shell/PlotContext';
import { SandboxLayout } from '../components/sandbox/SandboxLayout';
import type { Trace } from '../components/sandbox/ProbePlot';
import { useSquareScales } from '../components/sandbox/useSquareScales';
import { NOTHING, useViewedInstruments, type Picture } from '../components/sandbox/ViewedInstruments';
import { ViewedPanel } from '../components/sandbox/ViewedPanel';
import type { PlotScene } from '../plot/scene';
import { toCsv } from '../core/serialize';
import { threeFigures } from './circuitUnits';
import { atom, bench, equation, foil, GOLD, grid, levels, pastNucleus, pile, series } from './nuclearDrawing';

/* Atoms, what is inside them, and what comes out. */

const REACH = 230;
const FRAMES: Record<NuclearView, Viewport> = {
  atom: { xMin: -9.6, xMax: 19, yMin: -9.6, yMax: 9.6 },
  levels: { xMin: -17, xMax: 15, yMin: -10.4, yMax: 10 },
  scatter: { xMin: -REACH, xMax: REACH, yMin: -REACH, yMax: REACH },
  foil: { xMin: -14.6, xMax: 10.6, yMin: -10.4, yMax: 11 },
  bench: { xMin: -2, xMax: 28.4, yMin: -8, yMax: 8 },
  decay: { xMin: -0.6, xMax: 20.6, yMin: -1, yMax: 19 },
  equation: { xMin: -11, xMax: 11, yMin: -7.6, yMax: 9 },
  series: { xMin: -12.6, xMax: 12, yMin: -11, yMax: 10 },
  chain: { xMin: -6, xMax: 24, yMin: -3, yMax: 15 },
};

export const NUCLEAR_CLOCKS: Record<NuclearView, { seconds: number; speed: number }> = {
  atom: { seconds: 10, speed: 1 },
  levels: { seconds: 60, speed: 1 },
  scatter: { seconds: 60, speed: 1 },
  foil: { seconds: 60, speed: 1 },
  bench: { seconds: 60, speed: 1 },
  decay: { seconds: 30, speed: 1 },
  equation: { seconds: 6, speed: 1 },
  series: { seconds: 10, speed: 1 },
  chain: { seconds: 30, speed: 1 },
};

/** Alphas a second at the foil. */
const RATE = 2000;

const RED = '#f87171';
const BLUE = '#38bdf8';
const GREEN = '#34d399';

const num = (cfg: NuclearConfig, key: string): number => cfg.values[`${cfg.view}.${key}`];
const pick = (cfg: NuclearConfig, key: string): string => cfg.choices[`${cfg.view}.${key}`];
const many = (n: number): string => Math.round(n).toLocaleString('en-GB').replace(/,/g, ' ');

/** Settings that would do nothing as things stand. */
const hiddenIn = (cfg: NuclearConfig) => (key: string): boolean => {
  if (cfg.view === 'bench') return key === 'thickness' && pick(cfg, 'absorber') === 'none';
  if (cfg.view === 'chain') return key === (pick(cfg, 'pile') === 'reactor' ? 'across' : 'rods');
  return false;
};

// ------------------------------------------------------------------ the pictures

function pictureOfAtom(cfg: NuclearConfig): Picture {
  const a = { protons: Math.max(1, Math.round(num(cfg, 'protons'))), neutrons: Math.max(0, Math.round(num(cfg, 'neutrons'))), electrons: Math.max(0, Math.round(num(cfg, 'electrons'))) };
  const says = describeAtom(a);
  const wide = 2 * nucleusRadius(says.mass);
  const size = ELEMENTS[a.protons - 1]?.radius;
  return {
    ...NOTHING,
    layers: atom(a, says),
    readings: [
      { label: 'Element', value: says.element },
      { label: 'Mass number', value: `${a.protons} + ${a.neutrons} = ${says.mass}` },
      { label: 'Charge', value: says.charge === 0 ? '0: an atom' : `${says.charge > 0 ? '+' : '−'}${Math.abs(says.charge)}: an ion` },
      { label: 'This isotope', value: says.share === null ? 'does not last: it decays' : `${threeFigures(says.share)}% of all ${says.element.toLowerCase()}` },
      { label: 'Nucleus across', value: `${threeFigures(wide)} × 10⁻¹⁵ m` },
      ...(Number.isFinite(size) ? [{ label: 'The atom is', value: `about ${many(Number(((2 * size * 1000) / wide).toPrecision(1)))} times wider` }] : []),
    ],
  };
}

function pictureOfLevels(cfg: NuclearConfig, t: number): Picture {
  const lower = Math.max(1, Math.min(5, Math.round(num(cfg, 'lower'))));
  const upper = Math.max(lower + 1, Math.min(6, Math.round(num(cfg, 'upper'))));
  const j = jump(lower, upper);
  return {
    ...NOTHING,
    layers: levels(lower, upper, t),
    readings: [
      { label: 'Jump', value: `level ${lower} to level ${upper}` },
      { label: 'Energy', value: `${threeFigures(j.energy)} eV` },
      { label: 'Wavelength', value: `${threeFigures(j.wavelength)} nm` },
      { label: 'Radiation', value: j.kind },
    ],
  };
}

function pictureOfScatter(cfg: NuclearConfig, paths: ReturnType<typeof pathPast>[], bright: ReturnType<typeof pathPast>, t: number): Picture {
  const charge = Math.round(num(cfg, 'charge'));
  const head = closest(Math.max(0.1, num(cfg, 'energy')), charge);
  const pudding = pick(cfg, 'model') === 'pudding';
  const miss = Math.abs(num(cfg, 'miss'));
  return {
    ...NOTHING,
    layers: pastNucleus(paths, bright, charge, pudding, t, REACH),
    readings: [
      { label: 'It misses by', value: `${threeFigures(miss)} fm` },
      { label: 'It is turned', value: pudding ? 'less than 0.02°' : `${threeFigures(deflection(miss, head))}°` },
      ...(pudding ? [] : [{ label: 'Head on it stops', value: `${threeFigures(head)} fm away` }]),
      { label: 'This picture is', value: 'a 600th of the atom across' },
    ],
  };
}

function pictureOfFoil(cfg: NuclearConfig, angles: Float32Array, t: number): Picture {
  const now = Math.min(angles.length, Math.floor(t * RATE));
  let some = 0;
  let back = 0;
  for (let i = 0; i < now; i++) {
    if (Math.abs(angles[i]) > 10) some++;
    if (Math.abs(angles[i]) > 90) back++;
  }
  const pudding = pick(cfg, 'model') === 'pudding';
  const share = beyond(90, num(cfg, 'energy'), 79, num(cfg, 'thickness'));
  return {
    ...NOTHING,
    layers: foil(angles, RATE, t),
    readings: [
      { label: 'Alphas so far', value: many(now) },
      { label: 'Nearly straight on', value: many(now - some) },
      { label: 'Turned over 10°', value: many(some) },
      { label: 'Bounced back', value: many(back) },
      { label: 'To be expected', value: pudding ? 'none back, ever' : `1 back in ${many(Number((1 / share).toPrecision(2)))}` },
    ],
  };
}

function benchOf(cfg: NuclearConfig): Bench {
  return {
    kind: pick(cfg, 'source') as RayKind,
    absorber: pick(cfg, 'absorber') as Absorber,
    thickness: Math.max(0, num(cfg, 'thickness')),
    distance: Math.max(0.5, num(cfg, 'distance')),
  };
}

function pictureOfBench(cfg: NuclearConfig, total: Float64Array, t: number): Picture {
  const b = benchOf(cfg);
  const s = SOURCE_BY_KIND.get(b.kind)!;
  const count = total[Math.min(total.length - 1, Math.floor(t * 10))];
  const through = transmission(b);
  return {
    layers: bench(b, t, count, num(cfg, 'background') >= 0.5),
    readings: [
      { label: 'Counted', value: `${many(count)} in ${t.toFixed(0)} s` },
      { label: 'Count rate', value: t >= 1 ? `${threeFigures(count / t)} a second` : '–' },
      { label: 'Get this far', value: through > 0.9995 ? 'all of them' : through < 5e-5 ? 'none' : `${threeFigures(100 * through)}%` },
      { label: 'Ions made in air', value: s.ionises >= 1 ? `about ${many(s.ionises)} pairs a mm` : 'hardly any' },
    ],
    charts: [],
    columns: [
      { id: 'distance', label: 'Distance', unit: 'cm', plain: true, colour: BLUE },
      { id: 'thickness', label: 'Thickness', unit: 'mm', plain: true, colour: GREEN },
      { id: 'seconds', label: 'Time', unit: 's', plain: true, colour: GOLD },
      { id: 'count', label: 'Count', unit: '', plain: true, colour: RED },
    ],
    now: { distance: b.distance, thickness: b.absorber === 'none' ? 0 : b.thickness, seconds: Math.round(t), count },
  };
}

function pictureOfDecay(cfg: NuclearConfig, times: Float64Array, t: number, tMax: number): Picture {
  const n = times.length;
  const half = Math.max(0.05, num(cfg, 'halfLife'));
  const left = stillThere(times, t);
  const points = 301;
  const xs = Float64Array.from({ length: points }, (_, i) => (i / (points - 1)) * tMax);
  const upTo = Math.max(2, Math.round((t / tMax) * (points - 1)) + 1);
  const real: Trace = { id: 'left', label: 'Nuclei left', unit: 'nuclei', colour: GOLD, xs: xs.slice(0, upTo), ys: xs.slice(0, upTo).map((v) => stillThere(times, v)) };
  const expected: Trace = { id: 'expected', label: 'Halving every half-life', unit: 'nuclei', colour: '#94a3b8', xs, ys: xs.map((v) => n * 0.5 ** (v / half)) };
  return {
    ...NOTHING,
    layers: grid(times, t),
    readings: [
      { label: 'Left', value: `${left} of ${n}` },
      { label: 'Half-lives gone by', value: (t / half).toFixed(1) },
      { label: 'Share left', value: `${threeFigures((100 * left) / n)}%` },
      { label: 'Halving would leave', value: `${threeFigures(100 * 0.5 ** (t / half))}%` },
      { label: 'In the last second', value: `${stillThere(times, Math.max(0, t - 1)) - left} decayed` },
    ],
    charts: [{ traces: [expected, real], xLabel: 'time (s)', xRange: [0, tMax], yRange: [0, n * 1.05], cursor: t }],
  };
}

function pictureOfEquation(cfg: NuclearConfig, t: number): Picture {
  const n = NUCLIDE_BY_ID.get(pick(cfg, 'nuclide')) ?? NUCLIDES[0];
  const child = daughterOf(n);
  const hidden = pick(cfg, 'answer') === 'hidden';
  return {
    ...NOTHING,
    layers: equation(n, hidden, t),
    readings: [
      { label: 'Sends out', value: `${/^[aeiou]/.test(EMITTED[n.decays].name) ? 'an' : 'a'} ${EMITTED[n.decays].name}` },
      { label: 'Becomes', value: hidden ? '?' : n.decays === 'gamma' ? 'itself, with less energy' : `${ELEMENTS[child.z - 1]?.name.toLowerCase()}-${child.a}` },
      { label: 'Half-life', value: n.halfLife },
      { label: 'Found in', value: n.found },
    ],
  };
}

function pictureOfSeries(cfg: NuclearConfig): Picture {
  const step = Math.max(0, Math.min(URANIUM_SERIES.length - 1, Math.round(num(cfg, 'step'))));
  const n = URANIUM_SERIES[step];
  return {
    ...NOTHING,
    layers: series(step),
    readings: [
      { label: 'Now', value: `${ELEMENTS[n.z - 1].name.toLowerCase()}-${n.a}` },
      { label: 'Protons, neutrons', value: `${n.z}, ${n.a - n.z}` },
      { label: 'Half-life', value: n.halfLife },
      { label: 'Next', value: n.decays ? `${n.decays} decay` : 'nothing: it lasts for ever' },
    ],
  };
}

function pictureOfChain(cfg: NuclearConfig, run: ChainRun, frame: number, tMax: number): Picture {
  const at = Math.min(frame, run.frames.length - 1);
  const f = run.frames[at];
  const reactor = run.spec.pile === 'reactor';
  const inLast = (from: number, to: number) => run.frames[Math.max(0, to)].splits - run.frames[Math.max(0, from)].splits;
  const second = Math.round(1 / TICK);
  const [recent, before] = [inLast(at - 2 * second, at), inLast(at - 4 * second, at - 2 * second)];
  const going = at < 4 * second || before < 8 ? (f.neutrons.length ? 'under way' : 'over') : recent > 1.15 * before ? 'growing' : recent < 0.87 * before ? 'dying away' : 'steady';
  const xs = Float64Array.from({ length: at + 1 }, (_, i) => i * TICK);
  return {
    ...NOTHING,
    layers: pile(run, frame, num(cfg, 'rods') / 100),
    readings: [
      { label: 'Neutrons now', value: String(f.neutrons.length / 4) },
      { label: 'Nuclei split', value: reactor ? String(f.splits) : `${f.splits} of ${f.whole.length}` },
      { label: 'Got away', value: `${f.escaped} neutrons` },
      ...(reactor ? [{ label: 'Absorbed', value: `${f.absorbed} neutrons` }] : []),
      { label: 'Energy released', value: f.splits ? `${threeFigures((f.splits * PER_SPLIT) / 1e-9)} × 10⁻⁹ J` : '0 J' },
      { label: 'The reaction is', value: reactor ? going : f.neutrons.length ? going : 'over' },
    ],
    charts: [
      {
        traces: [{ id: 'neutrons', label: 'Neutrons', unit: 'neutrons', colour: '#e2e8f0', xs: xs.length > 1 ? xs : Float64Array.from([0, 0.01]), ys: xs.length > 1 ? xs.map((_, i) => run.frames[i].neutrons.length / 4) : Float64Array.from([1, 1]) }],
        xLabel: 'time (s)',
        xRange: [0, tMax],
        cursor: at * TICK,
      },
    ],
  };
}

// ------------------------------------------------------------------ surface

/** The run is kept while the rods are moved: only what comes next is different. */
function useChain(cfg: NuclearConfig, t: number): { run: ChainRun; frame: number } | null {
  const held = useRef<{ key: string; run: ChainRun; rods: number } | null>(null);
  if (cfg.view !== 'chain') return null;
  const kind = pick(cfg, 'pile') as Pile;
  const rods = Math.max(0, Math.min(1, num(cfg, 'rods') / 100));
  const spec = { pile: kind, across: Math.max(3, Math.min(30, num(cfg, 'across'))), sample: Math.round(num(cfg, 'sample')) };
  const key = kind === 'reactor' ? `reactor ${spec.sample}` : JSON.stringify(spec);
  const frame = Math.round(t / TICK);
  if (!held.current || held.current.key !== key) held.current = { key, run: startChain(spec), rods };
  if (held.current.rods !== rods) {
    if (kind === 'reactor') rewindChain(held.current.run, frame);
    held.current.rods = rods;
  }
  extendChain(held.current.run, frame + 1, rods);
  return { run: held.current.run, frame };
}

export function NuclearSurface({ tab }: { tab: TabState }) {
  const cfg = tab.nuclear;
  const { t, tMax } = tab.timeline;
  const setNuclear = useStore((s) => s.setNuclear);
  const setViewport = useStore((s) => s.setViewport);
  const fitViewport = useStore((s) => s.fitViewport);
  const plotRef = usePlot2DRef();
  const chain = useChain(cfg, t);

  // A lump of uranium is as big as it is; the picture is made to fit it.
  const frameOf = (): Viewport => {
    if (!chain) return FRAMES[cfg.view];
    const { width, height, spec } = chain.run;
    return spec.pile === 'reactor' ? { xMin: -1, xMax: width + 1, yMin: -2, yMax: height + 4.8 } : { xMin: -5.5, xMax: width + 3, yMin: -2.6, yMax: height + 2 };
  };
  const lump = chain ? `${chain.run.spec.pile} ${chain.run.width}` : '';
  useEffect(() => {
    fitViewport(frameOf());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cfg.view, lump, tab.id]);
  useSquareScales(plotRef, tab.viewport, true, 'contain');

  const settings = JSON.stringify([cfg.view, cfg.values, cfg.choices, tMax]);
  /* eslint-disable react-hooks/exhaustive-deps */
  const alphas = useMemo(() => {
    if (cfg.view !== 'scatter') return null;
    const head = closest(Math.max(0.1, num(cfg, 'energy')), Math.round(num(cfg, 'charge')));
    const spread = pick(cfg, 'model') === 'pudding';
    // Evenly spaced across the beam, and none of them aimed dead at the middle.
    const paths = Array.from({ length: 18 }, (_, i) => pathPast((i - 8.5) * 23, head, REACH * 1.3, spread));
    return { paths, bright: pathPast(Math.abs(num(cfg, 'miss')), head, REACH * 1.3, spread) };
  }, [settings]);
  const angles = useMemo(() => {
    if (cfg.view !== 'foil') return null;
    const random = new Rng(Math.round(num(cfg, 'sample')) * 101 + 7);
    const nuclear = pick(cfg, 'model') === 'nucleus';
    return Float32Array.from({ length: Math.ceil(Math.min(300, tMax) * RATE) + 1 }, () => {
      const angle = foilAngle(Math.max(0.1, num(cfg, 'energy')), 79, Math.max(0.01, num(cfg, 'thickness')), nuclear, () => random.next());
      return random.next() < 0.5 ? angle : -angle;
    });
  }, [settings]);
  const total = useMemo(() => {
    if (cfg.view !== 'bench') return null;
    return counts(countRate(benchOf(cfg)) + (num(cfg, 'background') >= 0.5 ? BACKGROUND : 0), tMax, new Rng(Math.round(num(cfg, 'sample')) * 977 + 3));
  }, [settings]);
  const times = useMemo(() => {
    if (cfg.view !== 'decay') return null;
    const random = new Rng(Math.round(num(cfg, 'sample')) * 37 + 5);
    return decayTimes(Math.max(1, Math.min(2000, Math.round(num(cfg, 'count')))), Math.max(0.05, num(cfg, 'halfLife')), () => random.next());
  }, [settings]);
  /* eslint-enable react-hooks/exhaustive-deps */

  let picture: Picture;
  if (alphas) picture = pictureOfScatter(cfg, alphas.paths, alphas.bright, t);
  else if (angles) picture = pictureOfFoil(cfg, angles, t);
  else if (total) picture = pictureOfBench(cfg, total, t);
  else if (times) picture = pictureOfDecay(cfg, times, t, tMax);
  else if (chain) picture = pictureOfChain(cfg, chain.run, chain.frame, tMax);
  else if (cfg.view === 'levels') picture = pictureOfLevels(cfg, t);
  else if (cfg.view === 'equation') picture = pictureOfEquation(cfg, t);
  else if (cfg.view === 'series') picture = pictureOfSeries(cfg);
  else picture = pictureOfAtom(cfg);

  const scene: PlotScene = { viewport: tab.viewport, layers: picture.layers, showGrid: false, showMinorGrid: false, showAxes: false, ticksX: [], ticksY: [] };
  const instruments = useViewedInstruments({ cfg, views: NUCLEAR_VIEWS, picture, onChange: setNuclear, explain: () => explain(cfg), hidden: hiddenIn(cfg) });
  return (
    <SandboxLayout
      storageKey="nuclear"
      canvas={<Plot2D ref={plotRef} scene={scene} onViewportChange={setViewport} showCrosshair={false} readout={() => null} />}
      instruments={instruments}
    />
  );
}

export function NuclearPanel({ tab }: { tab: TabState }) {
  const setNuclear = useStore((s) => s.setNuclear);
  return <ViewedPanel tab={tab} cfg={tab.nuclear} views={NUCLEAR_VIEWS} onChange={setNuclear} clocks={NUCLEAR_CLOCKS} frames={FRAMES} hidden={hiddenIn(tab.nuclear)} />;
}

// ------------------------------------------------------------------ words

function explain(cfg: NuclearConfig): AnalyticResult {
  const card = (title: string, equations: string[], caveat: string): AnalyticResult => ({ title, equations, caveat, quantities: [], overlay: null });
  switch (cfg.view) {
    case 'atom':
      return card('What the numbers count', [String.raw`A = \text{protons} + \text{neutrons}`, String.raw`Z = \text{protons}`], 'Nothing here is to scale. Drawn as large as this, the nucleus would have its nearest electron half a kilometre away, and nearly all of the atom is empty. Electrons do not really go round in rings; the rings stand for energy levels.');
    case 'levels':
      return card('Energy of a level of hydrogen', [String.raw`E_n = -\frac{13.6\ \text{eV}}{n^2}`, String.raw`hf = \frac{hc}{\lambda} = E_{\text{upper}} - E_{\text{lower}}`], 'The ladder on the right is to scale. The rings are not: they are spaced evenly so that all six fit. Only hydrogen has levels as simple as these.');
    case 'scatter':
      return card('Turned by the electric force', [String.raw`F = \frac{1}{4\pi\varepsilon_0}\frac{(2e)(Ze)}{r^2}`, String.raw`\tan\frac{\theta}{2} = \frac{d}{2b}`], 'Here d is how close an alpha aimed straight at the nucleus gets and b is how far it would miss by. 1 fm is 10⁻¹⁵ m. The nucleus is taken to stay where it is, which for gold is nearly true, and electrons are left out because they are too light to matter.');
    case 'foil':
      return card('How many are turned past an angle', [String.raw`\frac{N(>\theta)}{N} = nt\,\pi\left(\frac{d}{2}\right)^2\cot^2\frac{\theta}{2}`], 'Only one in eighty is drawn, but every one turned past 12° is, so there look to be more of them than there are. The figures count them all. Every alpha is nudged a degree or so by the many atoms it passes, whichever model is right.');
    case 'bench':
      return card('Spreading out, and being stopped', [String.raw`\text{rate} \propto \frac{1}{(\text{distance})^2}`, String.raw`I = I_0\,e^{-\mu x}\ \text{(gamma)}`], 'Alphas all go about the same distance, betas thin out up to a furthest one, and gammas are halved by every so many millimetres and never quite stopped. The tube is taken to notice every alpha and beta that reaches it and one gamma in a hundred. Sixteen tracks a second are drawn, whatever the rate.');
    case 'decay':
      return card('The same chance every second', [String.raw`N = N_0\left(\tfrac{1}{2}\right)^{t/T_{1/2}}`], 'Each nucleus is given its own moment to go, drawn at random, and the halving is what comes of it. With a few dozen nuclei the steps wander well away from the smooth curve; with hundreds they keep close to it.');
    case 'equation':
      return card('What must balance', [String.raw`A_{\text{before}} = A_{\text{after}}`, String.raw`Z_{\text{before}} = Z_{\text{after}}`], 'In beta decay an antineutrino comes out as well. It has no charge and next to no mass, so it changes neither sum, and it is left out here as it is at GCSE.');
    case 'series':
      return card('Alpha and beta steps', [String.raw`\alpha:\ A - 4,\ Z - 2`, String.raw`\beta:\ A,\ Z + 1`], 'The main line of decay. A few nuclei in a thousand take side roads that rejoin it.');
    default:
      return card('One split leads to another', [FISSION, String.raw`\text{each split} \approx 200\ \text{MeV} = 3.2\times10^{-11}\ \text{J}`], 'Each split sends out two or three neutrons, 2.43 on average, and everything else follows from where they happen to go. It is a flat picture with neutrons slowed to a walk: in a real reactor each step takes a ten-thousandth of a second or less, and a lump that explodes is the size of a grapefruit, not a dozen atoms.');
  }
}

const FISSION = String.raw`{}^{1}_{0}\text{n} + {}^{235}_{92}\text{U} \rightarrow {}^{141}_{56}\text{Ba} + {}^{92}_{36}\text{Kr} + 3\,{}^{1}_{0}\text{n}`;

// ------------------------------------------------------------------ export

export function nuclearCsv(tab: TabState): string | null {
  const cfg = tab.nuclear;
  const { tMax } = tab.timeline;
  switch (cfg.view) {
    case 'bench':
      return cfg.taken.length ? toCsv(['distance (cm)', 'thickness (mm)', 'time (s)', 'count'], cfg.taken.map((r) => [r.distance ?? '', r.thickness ?? '', r.seconds ?? '', r.count ?? ''])) : null;
    case 'decay': {
      const random = new Rng(Math.round(num(cfg, 'sample')) * 37 + 5);
      const times = decayTimes(Math.max(1, Math.min(2000, Math.round(num(cfg, 'count')))), Math.max(0.05, num(cfg, 'halfLife')), () => random.next());
      return toCsv(['time (s)', 'nuclei left'], Array.from({ length: 101 }, (_, i) => (i / 100) * tMax).map((v) => [v, stillThere(times, v)]));
    }
    case 'series':
      return toCsv(['nuclide', 'protons', 'neutrons', 'decays by', 'half-life'], URANIUM_SERIES.map((n) => [`${symbolOf(n.z)}-${n.a}`, n.z, n.a - n.z, n.decays ?? '', n.halfLife]));
    case 'levels':
      return toCsv(['lower', 'upper', 'energy (eV)', 'wavelength (nm)'], [1, 2, 3, 4, 5].flatMap((a) => [2, 3, 4, 5, 6].filter((b) => b > a).map((b) => [a, b, jump(a, b).energy, jump(a, b).wavelength])));
    default:
      return null;
  }
}
