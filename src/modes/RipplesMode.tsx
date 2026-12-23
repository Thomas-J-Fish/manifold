import { useEffect, useMemo, useRef } from 'react';
import { useStore } from '../core/store';
import type { RipplesConfig, TabState, Viewport } from '../core/types';
import { CELL, DIPPER_AT, OBSTACLE_AT, ripple, runTank, shaken, startTank, TANK, type Dipper, type Obstacle, type Shaking, type Tank, type TankSpec } from '../core/physics/ripples';
import { RIPPLE_VIEWS, type RippleView } from '../core/physics/rippleViews';
import type { AnalyticResult } from '../core/physics/analytic';
import { Plot2D } from '../components/plot/Plot2D';
import { usePlot2DRef } from '../components/shell/PlotContext';
import { SandboxLayout } from '../components/sandbox/SandboxLayout';
import { useSquareScales } from '../components/sandbox/useSquareScales';
import { NOTHING, useViewedInstruments, type Picture } from '../components/sandbox/ViewedInstruments';
import { ViewedPanel } from '../components/sandbox/ViewedPanel';
import type { Layer, PlotScene } from '../plot/scene';
import { toCsv } from '../core/serialize';
import { threeFigures } from './circuitUnits';
import { arrow, closed, disc, headOn, line, words, type Point } from './drawing';

/* Waves you can watch the inside of: a ripple tank, and the particles of the air,
 * a rope and a pond as a wave goes through them. */

const FRAMES: Record<RippleView, Viewport> = {
  tank: { xMin: -0.6, xMax: TANK.width + 0.6, yMin: -8.6, yMax: TANK.height + 1.2 },
  shaking: { xMin: -5.6, xMax: 40.6, yMin: -11, yMax: 11 },
};

export const RIPPLE_CLOCKS: Record<RippleView, { seconds: number; speed: number }> = {
  tank: { seconds: 6, speed: 0.2 },
  shaking: { seconds: 20, speed: 1 },
};

const RED = '#f87171';
const AMBER = '#fbbf24';
const BLUE = '#38bdf8';
const GREEN = '#34d399';

const num = (cfg: RipplesConfig, key: string): number => cfg.values[`${cfg.view}.${key}`];
const pick = (cfg: RipplesConfig, key: string): string => cfg.choices[`${cfg.view}.${key}`];

const hiddenIn = (cfg: RipplesConfig) => (key: string): boolean => {
  if (cfg.view !== 'tank') return false;
  const obstacle = pick(cfg, 'obstacle');
  return (key === 'shallow' && obstacle !== 'shallow') || (key === 'gap' && obstacle !== 'gap') || (key === 'slant' && obstacle !== 'shallow' && obstacle !== 'wall');
};

const specOf = (cfg: RipplesConfig): TankSpec => ({
  dipper: pick(cfg, 'dipper') as Dipper,
  obstacle: pick(cfg, 'obstacle') as Obstacle,
  frequency: Math.max(1, Math.min(40, num(cfg, 'frequency'))),
  depth: Math.max(0.3, num(cfg, 'depth')),
  shallow: Math.max(0.3, num(cfg, 'shallow')),
  gap: Math.max(0.2, num(cfg, 'gap')),
  slant: ['shallow', 'wall'].includes(pick(cfg, 'obstacle')) ? num(cfg, 'slant') : 0,
});

/** The tank only ever runs forwards, so going back means starting again; it is quick. */
function useTank(cfg: RipplesConfig, t: number): Tank | null {
  const held = useRef<{ key: string; tank: Tank } | null>(null);
  if (cfg.view !== 'tank') return null;
  const spec = specOf(cfg);
  const key = JSON.stringify(spec);
  if (!held.current || held.current.key !== key || held.current.tank.time > t + held.current.tank.dt) held.current = { key, tank: startTank(spec) };
  runTank(held.current.tank, t);
  return held.current.tank;
}

/** Crests bright and troughs dark, as a lamp above throws them on the bench below. */
function surfaceOf(tank: Tank): ImageData {
  const { nx, ny, now, courant } = tank;
  const image = new ImageData(nx, ny);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const k = (ny - 1 - j) * nx + i;
      const p = 4 * (j * nx + i);
      if (courant[k] === 0) {
        image.data.set([148, 163, 184, 255], p);
        continue;
      }
      const s = 0.5 + 0.5 * Math.max(-1, Math.min(1, 1.25 * now[k]));
      image.data[p] = 8 + 190 * s * s;
      image.data[p + 1] = 40 + 195 * s;
      image.data[p + 2] = 90 + 160 * s;
      image.data[p + 3] = 255;
    }
  }
  return image;
}

function pictureOfTank(cfg: RipplesConfig, tank: Tank): Picture {
  const { spec } = tank;
  const deep = ripple(spec.frequency, spec.depth / 1000);
  const low = ripple(spec.frequency, spec.shallow / 1000);
  const answers = num(cfg, 'answers') >= 0.5;
  const shallow = spec.obstacle === 'shallow';
  const layers: Layer[] = [{ type: 'image', image: surfaceOf(tank), x0: 0, y0: 0, x1: TANK.width, y1: TANK.height, smooth: true }];
  if (shallow) {
    // The edge of the glass, where it runs across the tank.
    const edge: Point[] = [];
    for (let i = 0; i <= 400; i++) {
      const y = (i / 400) * TANK.height;
      const x = OBSTACLE_AT - ((y - TANK.height / 2) * Math.sin((spec.slant * Math.PI) / 180)) / Math.cos((spec.slant * Math.PI) / 180);
      if (x >= 0 && x <= TANK.width) edge.push([x, y]);
    }
    layers.push(line(edge, '#fde68a', 1.8, true));
    const label = (x: number, text: string): Layer => ({ ...words(x, TANK.height - 1.2, text, '#fef9c3', 12.5, true), background: 'rgba(15,23,42,0.7)' }) as Layer;
    layers.push(label(9, 'deep'), label(28, 'shallow'));
  }
  // ---- the dipper
  if (spec.dipper === 'straight') layers.push(closed([[DIPPER_AT - 0.25, 0.2], [DIPPER_AT + 0.25, 0.2], [DIPPER_AT + 0.25, TANK.height - 0.2], [DIPPER_AT - 0.25, TANK.height - 0.2]], '#b45309', '#fcd34d'));
  else for (const y of spec.dipper === 'point' ? [0.5] : [0.36, 0.64]) layers.push(disc(DIPPER_AT, y * TANK.height, 0.45, '#b45309', '#fcd34d'));
  layers.push(closed([[0, 0], [TANK.width, 0], [TANK.width, TANK.height], [0, TANK.height]], 'rgba(0,0,0,0)', '#94a3b8', 2));

  // ---- a ruler along the bottom of the tank
  for (let cm = 0; cm <= 30; cm++) {
    const x = 5 + cm;
    layers.push(line([[x, 0], [x, cm % 5 === 0 ? -0.8 : -0.4]], '#cbd5e1', 1.2));
    if (cm % 5 === 0) layers.push(words(x, -1.5, `${cm}`, '#cbd5e1', 11));
  }
  layers.push(words(TANK.width / 2 + 2, -2.5, 'centimetres', '#94a3b8', 11));

  // ---- the same water from the side, along the middle, ten times as tall
  const floor = -8;
  const level = (mm: number) => floor + 0.16 * mm + 0.5;
  const row = Math.floor(tank.ny / 2);
  const top: Point[] = Array.from({ length: tank.nx }, (_, i) => [(i + 0.5) * CELL, level(spec.depth) + 0.5 * Math.max(-1.4, Math.min(1.4, tank.now[row * tank.nx + i]))]);
  layers.push(closed([...top, [TANK.width, floor], [0, floor]], 'rgba(56,189,248,0.35)', '#7dd3fc', 1.6));
  if (shallow) {
    const rise = level(spec.depth - spec.shallow);
    layers.push(closed([[OBSTACLE_AT, floor], [TANK.width, floor], [TANK.width, rise], [OBSTACLE_AT, rise]], 'rgba(253,230,138,0.45)', '#fde68a', 1.2));
  }
  layers.push(words(2.2, level(spec.depth) + 1.6, 'side view', '#94a3b8', 11));

  return {
    layers,
    readings: [
      { label: 'Frequency', value: `${threeFigures(spec.frequency)} Hz` },
      { label: 'Time for one wave', value: `${threeFigures(1 / spec.frequency)} s` },
      ...(answers
        ? [
            { label: shallow ? 'Wavelength, deep' : 'Wavelength', value: `${threeFigures(100 * deep.wavelength)} cm` },
            { label: shallow ? 'Speed, deep' : 'Speed', value: `${threeFigures(100 * deep.speed)} cm/s` },
            ...(shallow
              ? [
                  { label: 'Wavelength, shallow', value: `${threeFigures(100 * low.wavelength)} cm` },
                  { label: 'Speed, shallow', value: `${threeFigures(100 * low.speed)} cm/s` },
                ]
              : []),
          ]
        : []),
    ],
    charts: [],
    columns: answers
      ? [
          { id: 'frequency', label: 'Frequency', unit: 'Hz', plain: true, colour: AMBER },
          { id: 'wavelength', label: 'Wavelength', unit: 'cm', plain: true, colour: BLUE },
          { id: 'depth', label: 'Depth', unit: 'mm', plain: true, colour: GREEN },
          { id: 'speed', label: 'Speed', unit: 'cm/s', plain: true, colour: RED },
        ]
      : [],
    // As a ruler and ten waves would give them.
    now: { frequency: spec.frequency, wavelength: Math.round(1000 * deep.wavelength) / 10, depth: spec.depth, speed: Math.round(1000 * deep.speed) / 10 },
  };
}

function pictureOfShaking(cfg: RipplesConfig, t: number): Picture {
  const kind = pick(cfg, 'kind') as Shaking;
  const wave = { size: Math.max(0, num(cfg, 'size')), wavelength: Math.max(1, num(cfg, 'wavelength')), frequency: Math.max(0, num(cfg, 'frequency')) };
  const layers: Layer[] = [];
  const width = 40;
  const k = (2 * Math.PI) / wave.wavelength;
  const at = (x: number, y: number) => shaken(kind, x, y, t, wave);
  const watched = { x: 20, y: kind === 'sound' ? 0.4 : 0 };
  const speed = wave.frequency * wave.wavelength;

  if (kind === 'sound') {
    const rows = 11;
    const xs: number[] = [];
    const ys: number[] = [];
    for (let i = 0; i <= 66; i++) {
      for (let j = 0; j < rows; j++) {
        // Shaken a little off the grid, or it looks like a fence and not like air.
        const jitter = (n: number) => 0.34 * (Math.sin(i * 12.9898 + j * 78.233 + n) * 43758.5453 - Math.floor(Math.sin(i * 12.9898 + j * 78.233 + n) * 43758.5453) - 0.5);
        const x0 = (i / 66) * width + jitter(0);
        const p = at(x0, -5 + j + jitter(5));
        if (Math.hypot(x0 - watched.x, -5 + j - watched.y) < 0.9) continue;
        xs.push(p.x);
        ys.push(p.y);
      }
    }
    layers.push({ type: 'points', xs, ys, colour: '#7dd3fc', radius: 2.6 });
    // ---- the loudspeaker, whose cone does what the first of the air does
    const push = at(0, 0).x;
    layers.push(closed([[-5, -3], [-3.4, -3], [-3.4, 3], [-5, 3]], '#374151'), closed([[-3.4, -2], [push - 0.7, -5.2], [push - 0.7, 5.2], [-3.4, 2]], '#64748b', '#e2e8f0'));
    // ---- bunched up and spread out
    const first = (((wave.frequency * t * wave.wavelength + wave.wavelength / 2) % wave.wavelength) + wave.wavelength) % wave.wavelength;
    for (let x = first - wave.wavelength; x < width + 1; x += wave.wavelength / 2) {
      // Where neighbours have been brought together the displacement falls fastest.
      const tight = Math.cos(k * x - 2 * Math.PI * wave.frequency * t) < 0;
      if (x > 1.5 && x < width - 1.5) layers.push(words(x, 6.6, tight ? 'C' : 'R', tight ? AMBER : '#94a3b8', 15, true));
    }
    layers.push(words(width / 2, 9, 'C: compression, where the air is bunched up', AMBER, 12), words(width / 2, 7.9, 'R: rarefaction, where it is spread out', '#cbd5e1', 12));
  } else if (kind === 'rope') {
    const beads = Array.from({ length: 81 }, (_, i): Point => {
      const p = at((i / 80) * width, 0);
      return [p.x, p.y * 3];
    });
    layers.push(line([[0, 0], [width, 0]], 'rgba(148,163,184,0.45)', 1.2, true), line(beads, 'rgba(125,211,252,0.7)', 3));
    layers.push({ type: 'points', xs: beads.filter((_, i) => i !== 40).map((p) => p[0]), ys: beads.filter((_, i) => i !== 40).map((p) => p[1]), colour: '#7dd3fc', radius: 4 });
    layers.push(disc(0, beads[0][1], 0.8, '#fbbf24', '#fef3c7'), words(-2.6, beads[0][1], 'hand', '#cbd5e1', 12));
  } else {
    const top = Array.from({ length: 161 }, (_, i): Point => {
      const p = at((i / 160) * width, 0);
      return [p.x, p.y];
    });
    layers.push(closed([...top, [width, -9], [0, -9]], 'rgba(56,189,248,0.18)', '#7dd3fc', 2.2));
    const xs: number[] = [];
    const ys: number[] = [];
    for (let i = 0; i <= 40; i++) for (let j = 1; j <= 8; j++) {
      const p = at(i, -j);
      xs.push(p.x);
      ys.push(p.y);
    }
    layers.push({ type: 'points', xs, ys, colour: '#7dd3fc', radius: 2.4, alpha: 0.8 });
  }

  // ---- the one to watch, and the line it keeps to
  const here = at(watched.x, watched.y);
  const tall = kind === 'rope' ? 3 : 1;
  const path = Array.from({ length: 49 }, (_, i): Point => {
    const p = shaken(kind, watched.x, watched.y, i / 48 / Math.max(0.01, wave.frequency), wave);
    return [p.x, p.y * tall];
  });
  layers.push(line(path, RED, 1.6, true), disc(here.x, here.y * tall, kind === 'water' ? 0.62 : 0.5, '#ef4444', '#fecaca', 1.6));
  // Above the top of its circle, so that the name stays put and clear of it.
  if (kind === 'water') layers.push(words(watched.x, watched.y + wave.size + 1.3, 'cork', '#fecaca', 12));
  // ---- which way the wave is going
  const y = kind === 'sound' ? -7.2 : kind === 'rope' ? 6.2 : 5.2;
  layers.push(arrow(14, y, 12, 0, GREEN, 3, 11), words(20, y - 1.1, 'the wave goes this way, and takes energy with it', '#86efac', 12.5));
  const way: Record<Shaking, string> = { sound: 'along the wave, to and fro', rope: 'across the wave, up and down', water: 'round and round' };
  if (kind !== 'water') {
    const [ux, uy] = kind === 'sound' ? [1, 0] : [0, 1];
    const reach = wave.size * tall + 0.9;
    layers.push(headOn(watched.x + ux * reach, watched.y + uy * reach, ux, uy, 0.32, RED), headOn(watched.x - ux * reach, watched.y - uy * reach, -ux, -uy, 0.32, RED));
  }
  return {
    ...NOTHING,
    layers,
    readings: [
      { label: 'The particles go', value: way[kind] },
      { label: 'So it is', value: kind === 'sound' ? 'longitudinal' : kind === 'rope' ? 'transverse' : 'nearly transverse on top' },
      { label: 'Frequency', value: `${threeFigures(wave.frequency)} Hz` },
      { label: 'Wavelength', value: `${threeFigures(wave.wavelength)} cm` },
      { label: 'Speed of the wave', value: `${threeFigures(speed)} cm/s` },
      { label: 'Red one, on average', value: 'goes nowhere' },
    ],
  };
}

export function RipplesSurface({ tab }: { tab: TabState }) {
  const cfg = tab.ripples;
  const { t } = tab.timeline;
  const setRipples = useStore((s) => s.setRipples);
  const setViewport = useStore((s) => s.setViewport);
  const fitViewport = useStore((s) => s.fitViewport);
  const plotRef = usePlot2DRef();
  const tank = useTank(cfg, t);
  useEffect(() => {
    fitViewport(FRAMES[cfg.view]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cfg.view, tab.id]);
  useSquareScales(plotRef, tab.viewport, true, 'contain');

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const picture = useMemo(() => (tank ? pictureOfTank(cfg, tank) : pictureOfShaking(cfg, t)), [cfg, t]);
  const scene: PlotScene = { viewport: tab.viewport, layers: picture.layers, showGrid: false, showMinorGrid: false, showAxes: false, ticksX: [], ticksY: [] };
  const instruments = useViewedInstruments({ cfg, views: RIPPLE_VIEWS, picture, onChange: setRipples, explain: () => explain(cfg), hidden: hiddenIn(cfg) });
  return (
    <SandboxLayout
      storageKey="ripples"
      canvas={<Plot2D ref={plotRef} scene={scene} onViewportChange={setViewport} showCrosshair={false} readout={() => null} />}
      instruments={instruments}
    />
  );
}

export function RipplesPanel({ tab }: { tab: TabState }) {
  const setRipples = useStore((s) => s.setRipples);
  return <ViewedPanel tab={tab} cfg={tab.ripples} views={RIPPLE_VIEWS} onChange={setRipples} clocks={RIPPLE_CLOCKS} frames={FRAMES} hidden={hiddenIn(tab.ripples)} />;
}

function explain(cfg: RipplesConfig): AnalyticResult {
  const card = (title: string, equations: string[], caveat: string): AnalyticResult => ({ title, equations, caveat, quantities: [], overlay: null });
  if (cfg.view === 'tank') {
    return card(
      'Ripples on shallow water',
      [String.raw`v = f\lambda`, String.raw`(2\pi f)^2 = \left(gk + \frac{\gamma k^3}{\rho}\right)\tanh(kd),\quad k = \frac{2\pi}{\lambda}`],
      'The waves are worked out from place to place all over the tank, so they bend, spread and add up by themselves. Their height is exaggerated and they do not die away as real ones do. The sides soak up what reaches them, as a tank’s sloping edges are there to. Slowed down five times.',
    );
  }
  return card(
    'What moves, and which way',
    [String.raw`v = f\lambda`, String.raw`y = A\sin(kx - 2\pi f t)`],
    'Sound is slowed down thousands of times and its movements are made millions of times larger: in ordinary speech the air is moved by less than the width of a bacterium. Water at the surface goes round in circles, which shrink as you go down.',
  );
}

export function ripplesCsv(tab: TabState): string | null {
  const cfg = tab.ripples;
  if (cfg.view !== 'tank') return null;
  if (cfg.taken.length) return toCsv(['frequency (Hz)', 'wavelength (cm)', 'depth (mm)', 'speed (cm/s)'], cfg.taken.map((r) => [r.frequency ?? '', r.wavelength ?? '', r.depth ?? '', r.speed ?? '']));
  const spec = specOf(cfg);
  return toCsv(['frequency (Hz)', 'wavelength (cm)', 'speed (cm/s)'], Array.from({ length: 18 }, (_, i) => i + 3).map((f) => [f, 100 * ripple(f, spec.depth / 1000).wavelength, 100 * ripple(f, spec.depth / 1000).speed]));
}

