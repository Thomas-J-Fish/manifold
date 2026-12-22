import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../core/store';
import type { NumberTheoryConfig, TabState } from '../core/types';
import {
  carmichaelLambda,
  continuedFraction,
  convergents,
  divisors,
  euclid,
  extendedGcd,
  factorise,
  fermatTest,
  gcd,
  isCarmichael,
  isPrime,
  legendreSymbol,
  millerRabin,
  mobius,
  mod,
  modPow,
  multiplicativeOrder,
  omega,
  primitiveRoots,
  quadraticResidues,
  rsaCrack,
  rsaDecrypt,
  rsaEncrypt,
  rsaKey,
  sieve,
  sigma,
  tau,
  totient,
  ulamSpiral,
  units,
} from '../core/math/numbers';
import { Plot2D } from '../components/plot/Plot2D';
import { usePlot2DRef } from '../components/shell/PlotContext';
import { SandboxLayout } from '../components/sandbox/SandboxLayout';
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
} from '../components/ui/controls';
import type { Layer, PlotScene } from '../plot/scene';
import { withAlpha } from '../plot/scene';
import { toCsv } from '../core/serialize';

/* Number theory, exactly.
 *
 * Every number in this mode is an integer and every answer is exact — there is
 * no tolerance anywhere behind it, which is unusual here and is the point. A
 * student can check anything on screen with a pencil, and that is a different
 * relationship with a piece of software than "the simulation says so".
 *
 * The five views are five different reasons to care about the same objects:
 *
 *   Modular    the ring ℤ/n as a table you can read — where the zero divisors
 *              are, which elements are units, what order each one has
 *   Euclid     the oldest algorithm still in use, as the sequence of divisions
 *              it actually is, with the square tiling that makes it geometry
 *   Primes     the sieve, and the two tests — one of which can be fooled
 *   RSA        every intermediate, on numbers small enough to follow, including
 *              breaking it
 *   Patterns   what the integers look like when you stand back: the Ulam
 *              spiral, the quadratic residues, the divisor landscape
 */

const UNIT = '#38bdf8';
const NONUNIT = '#475569';
const ACCENT = '#a78bfa';
const PRIME = '#34d399';
const COMPOSITE = '#475569';
const WARN = '#fb7185';
const GOLD = '#fbbf24';

const B = (n: number): bigint => BigInt(Math.max(0, Math.round(n)));

/**
 * The plot's height-to-width ratio, once it has drawn.
 *
 * Four of the five views draw a grid of cells that must be square: a
 * multiplication table with oblong cells still reads, but Euclid's tiling does
 * not — the whole argument of that picture is that the pieces *are* squares,
 * and drawn as rectangles it is not a proof of anything. The plot can only
 * report its aspect after a paint, because the plot area's width depends on how
 * wide the axis labels turned out, so this starts as null and fills in on the
 * next frame.
 */
function usePlotAspect(plotRef: ReturnType<typeof usePlot2DRef>): number | null {
  const [aspect, setAspect] = useState<number | null>(null);
  useEffect(() => {
    const read = () => {
      const value = plotRef.current?.plotAspect?.() ?? null;
      // Only on a real change: setting state to the same number every frame
      // would re-render forever.
      setAspect((current) => (value !== null && Math.abs((current ?? -1) - value) > 1e-4 ? value : current));
    };
    read();
    const id = window.setTimeout(read, 60);
    window.addEventListener('resize', read);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener('resize', read);
    };
  });
  return aspect;
}

/**
 * Widens whichever axis needs it so the requested rectangle fits with square
 * units. The rectangle is a minimum, never a crop: a table that has had its
 * last column cut off to preserve the aspect is worse than an oblong one.
 */
function squareUp(
  v: { xMin: number; xMax: number; yMin: number; yMax: number },
  aspect: number | null,
): { xMin: number; xMax: number; yMin: number; yMax: number } {
  if (!aspect || !Number.isFinite(aspect) || aspect <= 0) return v;
  const w = v.xMax - v.xMin;
  const h = v.yMax - v.yMin;
  if (w <= 0 || h <= 0) return v;
  const wanted = h / w;
  if (wanted > aspect) {
    // Too tall for the pane: widen x about its centre.
    const cx = (v.xMin + v.xMax) / 2;
    const half = h / aspect / 2;
    return { ...v, xMin: cx - half, xMax: cx + half };
  }
  const cy = (v.yMin + v.yMax) / 2;
  const half = (w * aspect) / 2;
  return { ...v, yMin: cy - half, yMax: cy + half };
}

/** A hue ramp over 0…n−1, so a table's structure is visible at a glance. */
function cellColour(value: number, n: number): string {
  if (value === 0) return '#0f172a';
  const hue = (value / Math.max(1, n)) * 320;
  return `hsl(${hue.toFixed(0)}, 62%, 46%)`;
}

// -------------------------------------------------------------------- scenes

/** The operation table of ℤ/n, one cell per pair. */
function modularScene(cfg: NumberTheoryConfig, aspect: number | null): PlotScene {
  const n = Math.max(2, Math.min(60, Math.round(cfg.modulus)));
  const big = B(n);
  const unitSet = new Set(units(big).map(Number));
  const layers: Layer[] = [];
  const labelled = n <= 26;

  const apply = (a: number, b: number): number => {
    if (cfg.operation === 'add') return (a + b) % n;
    if (cfg.operation === 'power') return Number(modPow(B(a), B(b), big));
    return (a * b) % n;
  };

  for (let a = 0; a < n; a++) {
    for (let b = 0; b < n; b++) {
      const v = apply(a, b);
      const dim = cfg.showUnits && cfg.operation === 'multiply' && !unitSet.has(a) && !unitSet.has(b);
      layers.push({
        type: 'rect',
        x0: b,
        y0: n - 1 - a,
        x1: b + 0.96,
        y1: n - 1 - a + 0.96,
        fill: dim ? withAlpha(cellColour(v, n), 0.22) : cellColour(v, n),
      });
      if (labelled) {
        layers.push({
          type: 'text',
          x: b + 0.48,
          y: n - 1 - a + 0.48,
          text: String(v),
          colour: dim ? '#64748b' : '#f8fafc',
          align: 'center',
          baseline: 'middle',
          size: n <= 16 ? 11 : 9,
        });
      }
    }
  }

  /* The row and column of the chosen generator, outlined. In the power table
   * this is the cyclic subgroup it generates, which is the thing worth seeing:
   * a primitive root's row is a permutation of every unit, and nothing else is. */
  const g = Math.max(0, Math.min(n - 1, Math.round(cfg.generator)));
  layers.push({ type: 'rect', x0: -0.04, y0: n - 1 - g - 0.04, x1: n + 0.04, y1: n - g, stroke: ACCENT });
  layers.push({ type: 'rect', x0: g - 0.04, y0: -0.04, x1: g + 1, y1: n + 0.04, stroke: ACCENT });

  const symbol = cfg.operation === 'add' ? '+' : cfg.operation === 'power' ? '^' : '×';
  return {
    viewport: squareUp({ xMin: -1.4, xMax: n + 0.4, yMin: -1.4, yMax: n + 0.4 }, aspect),
    layers,
    showGrid: false,
    showMinorGrid: false,
    showAxes: false,
    ticksX: [],
    ticksY: [],
    caption: `a ${symbol} b mod ${n}${labelled ? '' : ' — too large to label; the colour is the value'}`,
  };
}

/**
 * Euclid as geometry: the a × b rectangle tiled with the largest squares that
 * fit, over and over.
 *
 * This is the algorithm as the Greeks had it — anthyphairesis, repeated
 * subtraction — and it makes the gcd visible as the side of the last square.
 * The number of squares of each size is that step's quotient, which is also the
 * continued fraction, so one picture carries three facts.
 */
function euclidScene(cfg: NumberTheoryConfig, aspect: number | null): PlotScene {
  const { steps } = euclid(B(cfg.a), B(cfg.b));
  const layers: Layer[] = [];
  const width = Math.max(1, Math.abs(Math.round(cfg.a)));
  const height = Math.max(1, Math.abs(Math.round(cfg.b)));

  /* The rectangle is consumed from one end, alternating direction each step —
   * which is what makes it a spiral of squares rather than a staircase. */
  let x0 = 0;
  let y0 = 0;
  let w = width;
  let h = height;
  let horizontal = width >= height;

  steps.forEach((step, index) => {
    const side = Number(step.b);
    const count = Number(step.q);
    if (!Number.isFinite(side) || side <= 0 || count <= 0 || count > 400) return;
    const shade = `hsl(${(index * 47) % 360}, 60%, ${52 - Math.min(index, 6) * 3}%)`;
    for (let k = 0; k < count; k++) {
      const sx = horizontal ? x0 + k * side : x0;
      const sy = horizontal ? y0 : y0 + k * side;
      layers.push({
        type: 'rect',
        x0: sx,
        y0: sy,
        x1: sx + side,
        y1: sy + side,
        fill: withAlpha(shade, 0.55),
        stroke: '#0f172a',
      });
    }
    if (side > Math.max(width, height) * 0.045) {
      layers.push({
        type: 'text',
        x: (horizontal ? x0 + side / 2 : x0 + side / 2),
        y: (horizontal ? y0 + side / 2 : y0 + side / 2),
        text: String(side),
        colour: '#f8fafc',
        align: 'center',
        baseline: 'middle',
        size: 11,
      });
    }
    if (horizontal) {
      x0 += count * side;
      w -= count * side;
    } else {
      y0 += count * side;
      h -= count * side;
    }
    horizontal = !horizontal;
  });

  layers.push({ type: 'rect', x0: 0, y0: 0, x1: width, y1: height, stroke: '#e2e8f0' });

  const span = Math.max(width, height);
  return {
    viewport: squareUp({ xMin: -span * 0.06, xMax: width + span * 0.06, yMin: -span * 0.06, yMax: height + span * 0.06 }, aspect),
    layers,
    showGrid: false,
    showMinorGrid: false,
    showAxes: false,
    ticksX: [],
    ticksY: [],
    caption: `${width} × ${height}, tiled by squares. The smallest square's side is the gcd.`,
  };
}

/** The sieve, as a grid struck out prime by prime as the clock runs. */
function sieveScene(cfg: NumberTheoryConfig, upTo: number, aspect: number | null): PlotScene {
  const limit = Math.max(10, Math.min(2500, Math.round(cfg.sieveLimit)));
  const result = sieve(limit);
  const cols = Math.max(10, Math.round(Math.sqrt(limit * 1.6)));
  const rows = Math.ceil((limit + 1) / cols);
  const layers: Layer[] = [];
  const labelled = limit <= 400;

  for (let v = 2; v <= limit; v++) {
    const col = (v - 2) % cols;
    const row = Math.floor((v - 2) / cols);
    // Struck only once the sieve has reached the prime that strikes it.
    const struck = !result.prime[v] && result.struckBy[v] <= upTo;
    const known = result.prime[v] && v <= upTo * upTo;
    layers.push({
      type: 'rect',
      x0: col,
      y0: rows - 1 - row,
      x1: col + 0.94,
      y1: rows - 1 - row + 0.94,
      fill: struck
        ? withAlpha(cellColour(result.struckBy[v], 40), 0.35)
        : result.prime[v]
          ? known
            ? PRIME
            : withAlpha(PRIME, 0.5)
          : withAlpha(COMPOSITE, 0.55),
    });
    if (labelled) {
      layers.push({
        type: 'text',
        x: col + 0.47,
        y: rows - 1 - row + 0.47,
        text: String(v),
        colour: struck ? '#64748b' : '#f8fafc',
        align: 'center',
        baseline: 'middle',
        size: limit <= 150 ? 10 : 8,
      });
    }
  }

  return {
    viewport: squareUp({ xMin: -0.6, xMax: cols + 0.6, yMin: -0.6, yMax: rows + 0.6 }, aspect),
    layers,
    showGrid: false,
    showMinorGrid: false,
    showAxes: false,
    ticksX: [],
    ticksY: [],
    caption: `Striking out multiples of every prime up to ${upTo}.`,
  };
}

/** The Miller–Rabin sequence as a strip: a^d, then squared, then squared again. */
function witnessScene(cfg: NumberTheoryConfig): PlotScene {
  const n = B(cfg.candidate);
  const trace = millerRabin(n, B(cfg.witnessBase));
  const layers: Layer[] = [];
  const count = Math.max(1, trace.sequence.length);

  trace.sequence.forEach((value, i) => {
    const isOne = value === 1n;
    const isMinusOne = value === n - 1n;
    layers.push({
      type: 'rect',
      x0: i + 0.06,
      y0: 0.25,
      x1: i + 0.94,
      y1: 0.75,
      fill: isMinusOne ? PRIME : isOne ? (i === 0 ? PRIME : WARN) : withAlpha(UNIT, 0.5),
    });
    layers.push({
      type: 'text',
      x: i + 0.5,
      y: 0.5,
      text: isMinusOne ? `${value} = −1` : String(value),
      colour: '#f8fafc',
      align: 'center',
      baseline: 'middle',
      size: count > 8 ? 9 : 11,
    });
    layers.push({
      type: 'text',
      x: i + 0.5,
      y: 0.14,
      text: i === 0 ? 'a^d' : `a^(d·2^${i})`,
      colour: '#94a3b8',
      align: 'center',
      baseline: 'middle',
      size: 9,
    });
  });

  return {
    viewport: { xMin: -0.3, xMax: count + 0.3, yMin: -0.2, yMax: 1.1 },
    layers,
    showGrid: false,
    showMinorGrid: false,
    showAxes: false,
    ticksX: [],
    ticksY: [],
    caption: trace.reason,
  };
}

/** The Ulam spiral: every integer placed, the primes lit. */
function ulamScene(cfg: NumberTheoryConfig, aspect: number | null): PlotScene {
  const count = Math.max(100, Math.min(120_000, Math.round(cfg.spiralCount)));
  const { x, y } = ulamSpiral(count);
  const flags = sieve(count);
  const px: number[] = [];
  const py: number[] = [];
  for (let v = 2; v <= count; v++) {
    if (!flags.prime[v]) continue;
    px.push(x[v]);
    py.push(y[v]);
  }
  const layers: Layer[] = [
    { type: 'points', xs: px, ys: py, colour: PRIME, radius: count > 30_000 ? 0.9 : count > 8000 ? 1.4 : 2.2 },
  ];

  if (cfg.showQuadratic) {
    /* Euler's n² + n + 41 is prime for every n from 0 to 39, and it lies along
     * one diagonal of the spiral — which is what the streaks *are*. */
    const qx: number[] = [];
    const qy: number[] = [];
    for (let k = 0; k * k + k + 41 <= count; k++) {
      const v = k * k + k + 41;
      qx.push(x[v]);
      qy.push(y[v]);
    }
    layers.push({ type: 'points', xs: qx, ys: qy, colour: GOLD, radius: 3, shape: 'square' });
  }

  const half = Math.ceil(Math.sqrt(count) / 2) + 1;
  return {
    viewport: squareUp({ xMin: -half, xMax: half, yMin: -half, yMax: half }, aspect),
    layers,
    showGrid: false,
    showMinorGrid: false,
    showAxes: false,
    ticksX: [],
    ticksY: [],
    caption: cfg.showQuadratic ? 'Gold: n² + n + 41, prime for n = 0…39.' : 'Every dot is a prime.',
  };
}

/** Quadratic residues mod p, as a grid — Gauss's picture. */
function residueScene(cfg: NumberTheoryConfig, aspect: number | null): PlotScene {
  const p = B(Math.max(3, Math.min(400, Math.round(cfg.modulus))));
  const n = Number(p);
  const prime = isPrime(p);
  const residues = new Set(quadraticResidues(p).map(Number));
  const cols = Math.max(8, Math.round(Math.sqrt(n * 1.6)));
  const rows = Math.ceil(n / cols);
  const layers: Layer[] = [];

  for (let a = 0; a < n; a++) {
    const col = a % cols;
    const row = Math.floor(a / cols);
    const isResidue = a !== 0 && residues.has(a);
    layers.push({
      type: 'rect',
      x0: col,
      y0: rows - 1 - row,
      x1: col + 0.94,
      y1: rows - 1 - row + 0.94,
      fill: a === 0 ? '#0f172a' : isResidue ? UNIT : withAlpha(NONUNIT, 0.7),
    });
    if (n <= 200) {
      layers.push({
        type: 'text',
        x: col + 0.47,
        y: rows - 1 - row + 0.47,
        text: String(a),
        colour: '#f8fafc',
        align: 'center',
        baseline: 'middle',
        size: n <= 80 ? 10 : 8,
      });
    }
  }

  return {
    viewport: squareUp({ xMin: -0.6, xMax: cols + 0.6, yMin: -0.6, yMax: rows + 0.6 }, aspect),
    layers,
    showGrid: false,
    showMinorGrid: false,
    showAxes: false,
    ticksX: [],
    ticksY: [],
    caption: prime
      ? `Blue: the squares mod ${n}. Exactly half of the non-zero residues, always.`
      : `${n} is not prime, so "square" is not the clean half-and-half it is for a prime.`,
  };
}

/**
 * The divisor landscape: τ(n), σ(n), φ(n) or ω(n) against n.
 *
 * The rays are the picture worth having. τ(n) lies on curves because a number's
 * divisor count depends on the *shape* of its factorisation, not its size; φ(n)
 * has a sharp upper edge along n−1 made entirely of primes, and lower rays at
 * n/2, n/3 and so on. None of that is obvious from the definition and all of it
 * is obvious from the plot.
 */
function landscapeScene(cfg: NumberTheoryConfig): PlotScene {
  const limit = Math.max(50, Math.min(4000, Math.round(cfg.spiralCount / 4)));
  const xs: number[] = [];
  const ys: number[] = [];
  const primeX: number[] = [];
  const primeY: number[] = [];
  const flags = sieve(limit);
  for (let n = 1; n <= limit; n++) {
    const big = BigInt(n);
    const v =
      cfg.landscape === 'tau'
        ? Number(tau(big))
        : cfg.landscape === 'sigma'
          ? Number(sigma(big))
          : cfg.landscape === 'phi'
            ? Number(totient(big))
            : omega(big);
    xs.push(n);
    ys.push(v);
    if (flags.prime[n]) {
      primeX.push(n);
      primeY.push(v);
    }
  }
  const top = Math.max(1, ...ys);
  const label =
    cfg.landscape === 'tau'
      ? 'τ(n) — how many divisors'
      : cfg.landscape === 'sigma'
        ? 'σ(n) — the divisors added up'
        : cfg.landscape === 'phi'
          ? 'φ(n) — how many are coprime to it'
          : 'ω(n) — how many distinct primes';

  return {
    viewport: { xMin: 0, xMax: limit * 1.02, yMin: -top * 0.04, yMax: top * 1.06 },
    layers: [
      { type: 'points', xs, ys, colour: withAlpha(UNIT, 0.7), radius: limit > 1500 ? 1 : 1.8 },
      { type: 'points', xs: primeX, ys: primeY, colour: PRIME, radius: limit > 1500 ? 1.2 : 2.2 },
    ],
    showGrid: true,
    showMinorGrid: false,
    showAxes: true,
    xLabel: 'n',
    yLabel: label,
    legend: [
      { label: 'every n', colour: UNIT },
      { label: 'primes', colour: PRIME },
    ],
  };
}

/** RSA has nothing to draw: the numbers are the object, and they are on the right. */
function rsaScene(key: ReturnType<typeof rsaKey>, message: bigint, cipher: bigint): PlotScene {
  const layers: Layer[] = [];
  const stages: [string, string][] = [
    ['message m', message.toString()],
    ['m^e mod n', cipher.toString()],
    ['c^d mod n', rsaDecrypt(cipher, key).toString()],
  ];
  stages.forEach(([label, value], i) => {
    layers.push({
      type: 'rect',
      x0: i * 1.2 + 0.05,
      y0: 0.3,
      x1: i * 1.2 + 1.05,
      y1: 0.75,
      fill: i === 1 ? withAlpha(WARN, 0.5) : withAlpha(PRIME, 0.45),
    });
    layers.push({
      type: 'text',
      x: i * 1.2 + 0.55,
      y: 0.53,
      text: value,
      colour: '#f8fafc',
      align: 'center',
      baseline: 'middle',
      size: 15,
      bold: true,
    });
    layers.push({
      type: 'text',
      x: i * 1.2 + 0.55,
      y: 0.2,
      text: label,
      colour: '#94a3b8',
      align: 'center',
      baseline: 'middle',
      size: 11,
    });
    if (i < stages.length - 1) {
      layers.push({
        type: 'text',
        x: i * 1.2 + 1.13,
        y: 0.53,
        text: '→',
        colour: '#64748b',
        align: 'center',
        baseline: 'middle',
        size: 18,
      });
    }
  });
  return {
    viewport: { xMin: -0.1, xMax: 3.55, yMin: 0, yMax: 1 },
    layers,
    showGrid: false,
    showMinorGrid: false,
    showAxes: false,
    ticksX: [],
    ticksY: [],
    caption: 'Encrypting and decrypting are the same operation with different exponents.',
  };
}

// --------------------------------------------------------------------- panel

const VIEWS = [
  { value: 'modular' as const, label: 'Modular', title: 'The ring ℤ/n as a table.' },
  { value: 'euclid' as const, label: 'Euclid', title: 'The gcd as a sequence of divisions.' },
  { value: 'primes' as const, label: 'Primes', title: 'Sieving, testing and factoring.' },
  { value: 'rsa' as const, label: 'RSA', title: 'A key small enough to follow.' },
  { value: 'patterns' as const, label: 'Patterns', title: 'What the integers look like from a distance.' },
];

export function NumberTheoryPanel({ tab }: { tab: TabState }) {
  const cfg = tab.numberTheory;
  const set = useStore((s) => s.setNumberTheory);
  const commit = useStore((s) => s.commit);

  return (
    <>
      <Collapsible title="View" defaultOpen>
        <SegmentedControl size="sm" value={cfg.view} onChange={(view) => set({ view })} options={VIEWS} />
      </Collapsible>

      {cfg.view === 'modular' && (
        <Collapsible title="The ring">
          <Field label={`Modulus n = ${cfg.modulus}`} hint="Composite moduli have zero divisors; prime ones do not.">
            <Slider value={cfg.modulus} min={2} max={60} step={1} onChange={(modulus) => set({ modulus })} />
          </Field>
          <NumberField
            value={cfg.modulus}
            min={2}
            max={60}
            step={1}
            onChange={(modulus) => {
              commit();
              set({ modulus });
            }}
          />
          <Field label="Operation">
            <SegmentedControl
              size="sm"
              value={cfg.operation}
              onChange={(operation) => set({ operation })}
              options={[
                { value: 'multiply' as const, label: 'a × b' },
                { value: 'add' as const, label: 'a + b' },
                { value: 'power' as const, label: 'a^b' },
              ]}
            />
          </Field>
          <Field label={`Element a = ${cfg.generator}`} hint="Its row and column are outlined, and its order is worked out beside.">
            <Slider
              value={cfg.generator}
              min={0}
              max={Math.max(1, cfg.modulus - 1)}
              step={1}
              onChange={(generator) => set({ generator })}
            />
          </Field>
          <Toggle
            label="Dim the non-units"
            hint="Everything sharing a factor with n. In the × table those rows contain a zero."
            checked={cfg.showUnits}
            onChange={(showUnits) => set({ showUnits })}
          />
        </Collapsible>
      )}

      {cfg.view === 'euclid' && (
        <Collapsible title="The pair">
          <Row>
            <div className="flex-1">
              <Field label="a">
                <NumberField
                  value={cfg.a}
                  min={1}
                  max={100_000}
                  step={1}
                  onChange={(a) => {
                    commit();
                    set({ a: Math.max(1, Math.round(a)) });
                  }}
                />
              </Field>
            </div>
            <div className="flex-1">
              <Field label="b">
                <NumberField
                  value={cfg.b}
                  min={1}
                  max={100_000}
                  step={1}
                  onChange={(b) => {
                    commit();
                    set({ b: Math.max(1, Math.round(b)) });
                  }}
                />
              </Field>
            </div>
          </Row>
          <Row>
            <Button
              className="flex-1"
              title="Consecutive Fibonacci numbers are the worst case — Lamé's theorem"
              onClick={() => {
                commit();
                set({ a: 6765, b: 4181 });
              }}
            >
              Worst case
            </Button>
            <Button
              className="flex-1"
              onClick={() => {
                commit();
                set({ a: 1071, b: 462 });
              }}
            >
              Textbook pair
            </Button>
          </Row>
        </Collapsible>
      )}

      {cfg.view === 'primes' && (
        <Collapsible title="Primes">
          <Field label="What to look at">
            <SegmentedControl
              size="sm"
              value={cfg.primeView}
              onChange={(primeView) => set({ primeView })}
              options={[
                { value: 'sieve' as const, label: 'Sieve' },
                { value: 'test' as const, label: 'Test one' },
                { value: 'factor' as const, label: 'Factor' },
              ]}
            />
          </Field>
          {cfg.primeView === 'sieve' ? (
            <Field label={`Up to ${cfg.sieveLimit}`} hint="Press play to watch the passes.">
              <Slider
                value={cfg.sieveLimit}
                min={20}
                max={2000}
                step={10}
                onChange={(sieveLimit) => set({ sieveLimit })}
              />
            </Field>
          ) : (
            <>
              <Field label="The number in question">
                <NumberField
                  value={cfg.candidate}
                  min={2}
                  max={1e12}
                  step={1}
                  onChange={(candidate) => {
                    commit();
                    set({ candidate: Math.max(2, Math.round(candidate)) });
                  }}
                />
              </Field>
              {cfg.primeView === 'test' && (
                <Field label={`Base a = ${cfg.witnessBase}`} hint="Some bases expose a composite and some are fooled by it.">
                  <Slider
                    value={cfg.witnessBase}
                    min={2}
                    max={Math.max(3, Math.min(200, cfg.candidate - 2))}
                    step={1}
                    onChange={(witnessBase) => set({ witnessBase })}
                  />
                </Field>
              )}
              <Row>
                {[561, 1105, 1729, 7919, 104729].map((n) => (
                  <Button
                    key={n}
                    className="flex-1"
                    onClick={() => {
                      commit();
                      set({ candidate: n });
                    }}
                  >
                    {n}
                  </Button>
                ))}
              </Row>
            </>
          )}
        </Collapsible>
      )}

      {cfg.view === 'rsa' && (
        <Collapsible title="The key">
          <Row>
            <div className="flex-1">
              <Field label="p (prime)">
                <NumberField
                  value={cfg.p}
                  min={2}
                  max={1e7}
                  step={1}
                  onChange={(p) => {
                    commit();
                    set({ p: Math.max(2, Math.round(p)) });
                  }}
                />
              </Field>
            </div>
            <div className="flex-1">
              <Field label="q (prime)">
                <NumberField
                  value={cfg.q}
                  min={2}
                  max={1e7}
                  step={1}
                  onChange={(q) => {
                    commit();
                    set({ q: Math.max(2, Math.round(q)) });
                  }}
                />
              </Field>
            </div>
          </Row>
          <Field label="Public exponent e" hint="Must be coprime to λ(n). 65537 is the usual real-world choice.">
            <NumberField
              value={cfg.e}
              min={3}
              max={1e7}
              step={2}
              onChange={(e) => {
                commit();
                set({ e: Math.max(3, Math.round(e)) });
              }}
            />
          </Field>
          <Field label={`Message m = ${cfg.message}`} hint="Any number below n. Above it, only m mod n survives the round trip.">
            <Slider
              value={cfg.message}
              min={0}
              max={Math.max(1, cfg.p * cfg.q - 1)}
              step={1}
              onChange={(message) => set({ message })}
            />
          </Field>
          <Toggle
            label="Show the private exponent"
            checked={cfg.revealPrivate}
            onChange={(revealPrivate) => set({ revealPrivate })}
          />
        </Collapsible>
      )}

      {cfg.view === 'patterns' && (
        <Collapsible title="The picture">
          <Field label="Which one">
            <Select
              value={cfg.pattern}
              onChange={(pattern) => set({ pattern: pattern as typeof cfg.pattern })}
              options={[
                { value: 'ulam', label: 'Ulam spiral' },
                { value: 'residues', label: 'Quadratic residues' },
                { value: 'landscape', label: 'Divisor landscape' },
              ]}
            />
          </Field>
          {cfg.pattern === 'ulam' && (
            <>
              <Field label={`Up to ${cfg.spiralCount.toLocaleString()}`}>
                <Slider
                  value={cfg.spiralCount}
                  min={400}
                  max={80_000}
                  step={400}
                  onChange={(spiralCount) => set({ spiralCount })}
                />
              </Field>
              <Toggle
                label="Mark n² + n + 41"
                hint="Euler's polynomial: prime for every n from 0 to 39, and one of the spiral's streaks."
                checked={cfg.showQuadratic}
                onChange={(showQuadratic) => set({ showQuadratic })}
              />
            </>
          )}
          {cfg.pattern === 'residues' && (
            <Field label={`Modulus ${cfg.modulus}`} hint="Try a prime, then one that is not.">
              <Slider value={cfg.modulus} min={3} max={200} step={1} onChange={(modulus) => set({ modulus })} />
            </Field>
          )}
          {cfg.pattern === 'landscape' && (
            <>
              <Field label="Function">
                <Select
                  value={cfg.landscape}
                  onChange={(landscape) => set({ landscape: landscape as typeof cfg.landscape })}
                  options={[
                    { value: 'tau', label: 'τ(n) — divisor count' },
                    { value: 'sigma', label: 'σ(n) — divisor sum' },
                    { value: 'phi', label: 'φ(n) — Euler totient' },
                    { value: 'omega', label: 'ω(n) — distinct primes' },
                  ]}
                />
              </Field>
              <Field label={`Up to ${Math.round(cfg.spiralCount / 4).toLocaleString()}`}>
                <Slider
                  value={cfg.spiralCount}
                  min={400}
                  max={16_000}
                  step={200}
                  onChange={(spiralCount) => set({ spiralCount })}
                />
              </Field>
            </>
          )}
        </Collapsible>
      )}
    </>
  );
}

// ------------------------------------------------------------------- surface

export function NumberTheorySurface({ tab }: { tab: TabState }) {
  const cfg = tab.numberTheory;
  const plotRef = usePlot2DRef();

  /* The sieve's clock: one pass per prime, so the timeline steps through the
   * primes up to √limit rather than through arbitrary fractions of a second. */
  const sievePass = useMemo(() => {
    const limit = Math.max(10, Math.min(2500, Math.round(cfg.sieveLimit)));
    const passes = sieve(Math.floor(Math.sqrt(limit))).primes;
    if (!passes.length) return limit;
    const span = Math.max(1e-9, tab.timeline.tMax - tab.timeline.tMin);
    const fraction = (tab.timeline.t - tab.timeline.tMin) / span;
    const index = Math.min(passes.length - 1, Math.floor(fraction * passes.length));
    return passes[index];
  }, [cfg.sieveLimit, tab.timeline.t, tab.timeline.tMin, tab.timeline.tMax]);

  const aspect = usePlotAspect(plotRef);
  const key = useMemo(() => rsaKey(B(cfg.p), B(cfg.q), B(cfg.e)), [cfg.p, cfg.q, cfg.e]);

  const scene = useMemo<PlotScene>(() => {
    switch (cfg.view) {
      case 'modular':
        return modularScene(cfg, aspect);
      case 'euclid':
        return euclidScene(cfg, aspect);
      case 'primes':
        return cfg.primeView === 'sieve'
          ? sieveScene(cfg, sievePass, aspect)
          : cfg.primeView === 'test'
            ? witnessScene(cfg)
            : factorScene(cfg);
      case 'rsa': {
        if (key.error) {
          return { viewport: { xMin: 0, xMax: 1, yMin: 0, yMax: 1 }, layers: [], showGrid: false, showMinorGrid: false, showAxes: false, ticksX: [], ticksY: [] };
        }
        const m = mod(B(cfg.message), key.n);
        return rsaScene(key, m, rsaEncrypt(m, key));
      }
      case 'patterns':
      default:
        return cfg.pattern === 'ulam'
          ? ulamScene(cfg, aspect)
          : cfg.pattern === 'residues'
            ? residueScene(cfg, aspect)
            : landscapeScene(cfg);
    }
  }, [cfg, sievePass, key, aspect]);

  return (
    <SandboxLayout
      storageKey="number-theory"
      canvas={
        <div className="h-full w-full">
          <Plot2D ref={plotRef} scene={scene} />
        </div>
      }
      instruments={<Instruments tab={tab} sievePass={sievePass} />}
    />
  );
}

/** The factorisation, as a bar per prime power. */
function factorScene(cfg: NumberTheoryConfig): PlotScene {
  const n = B(cfg.candidate);
  const f = factorise(n);
  const layers: Layer[] = [];
  const top = Math.max(1, ...f.map((x) => x.power));
  f.forEach((x, i) => {
    layers.push({ type: 'rect', x0: i + 0.15, y0: 0, x1: i + 0.85, y1: x.power, fill: UNIT });
    layers.push({
      type: 'text',
      x: i + 0.5,
      y: x.power + top * 0.08,
      text: x.power === 1 ? `${x.prime}` : `${x.prime}^${x.power}`,
      colour: '#f8fafc',
      align: 'center',
      baseline: 'middle',
      size: 12,
    });
  });
  return {
    viewport: { xMin: -0.4, xMax: Math.max(1, f.length) + 0.4, yMin: -top * 0.25, yMax: top * 1.35 },
    layers,
    showGrid: false,
    showMinorGrid: false,
    showAxes: false,
    ticksX: [],
    ticksY: [],
    caption: f.length ? `${n} = ${f.map((x) => (x.power === 1 ? `${x.prime}` : `${x.prime}^${x.power}`)).join(' · ')}` : `${n} has no factorisation.`,
  };
}

function Instruments({ tab, sievePass }: { tab: TabState; sievePass: number }) {
  const cfg = tab.numberTheory;
  switch (cfg.view) {
    case 'modular':
      return <ModularReadout cfg={cfg} />;
    case 'euclid':
      return <EuclidReadout cfg={cfg} />;
    case 'primes':
      return <PrimeReadout cfg={cfg} sievePass={sievePass} />;
    case 'rsa':
      return <RsaReadout cfg={cfg} />;
    default:
      return <PatternReadout cfg={cfg} />;
  }
}

function ModularReadout({ cfg }: { cfg: NumberTheoryConfig }) {
  const n = B(Math.max(2, cfg.modulus));
  const facts = useMemo(() => {
    const u = units(n);
    const g = mod(B(cfg.generator), n);
    const order = multiplicativeOrder(g, n);
    const roots = primitiveRoots(n);
    const powers: bigint[] = [];
    if (order !== null) {
      let value = g;
      for (let k = 0; k < Number(order); k++) {
        powers.push(value);
        value = (value * g) % n;
      }
    }
    return { u, g, order, roots, powers, phi: totient(n), lambda: carmichaelLambda(n), prime: isPrime(n) };
  }, [n, cfg.generator]);

  return (
    <div className="space-y-3 p-3">
      <StatList>
        <Stat label="n" value={String(n)} />
        <Stat label="Prime?" value={facts.prime ? 'yes' : 'no'} />
        <Stat label="φ(n) — units" value={String(facts.phi)} emphasis />
        <Stat label="λ(n) — exponent" value={String(facts.lambda)} />
        <Stat label={`order of ${facts.g}`} value={facts.order === null ? 'not a unit' : String(facts.order)} emphasis />
      </StatList>

      {facts.order !== null && (
        <div>
          <p className="mb-1 text-2xs font-semibold uppercase tracking-wider text-ink-faint">
            The powers of {String(facts.g)}
          </p>
          <p className="font-mono text-2xs leading-relaxed text-ink">
            {facts.powers.map(String).join(' → ')} → {String(facts.powers[0] ?? '')}
          </p>
          <p className="mt-1 text-2xs leading-relaxed text-ink-faint">
            {facts.order === facts.phi
              ? `${facts.g} is a primitive root: its powers run through every unit before returning.`
              : `A cycle of ${facts.order}, which divides φ(n) = ${facts.phi} — Lagrange's theorem, visible.`}
          </p>
        </div>
      )}

      <div>
        <p className="mb-1 text-2xs font-semibold uppercase tracking-wider text-ink-faint">Units</p>
        <p className="font-mono text-2xs leading-relaxed text-ink-dim">{facts.u.map(String).join(', ')}</p>
      </div>

      <div>
        <p className="mb-1 text-2xs font-semibold uppercase tracking-wider text-ink-faint">Primitive roots</p>
        <p className="font-mono text-2xs leading-relaxed text-ink-dim">
          {facts.roots.length ? facts.roots.map(String).join(', ') : 'none — this group is not cyclic'}
        </p>
      </div>

      <Callout kind="info">
        {facts.prime
          ? `Every non-zero element is a unit, because ${n} is prime — which is exactly what makes ℤ/${n} a field.`
          : `The dimmed rows share a factor with ${n}. They are zero divisors: two non-zero numbers whose product is zero.`}
      </Callout>
    </div>
  );
}

function EuclidReadout({ cfg }: { cfg: NumberTheoryConfig }) {
  const a = B(Math.max(1, cfg.a));
  const b = B(Math.max(1, cfg.b));
  const { steps, gcd: g } = useMemo(() => euclid(a, b), [a, b]);
  const bezout = useMemo(() => extendedGcd(a, b), [a, b]);
  const cf = useMemo(() => continuedFraction(a, b), [a, b]);
  const conv = useMemo(() => convergents(cf), [cf]);

  return (
    <div className="space-y-3 p-3">
      <StatList>
        <Stat label="gcd(a, b)" value={String(g)} emphasis />
        <Stat label="lcm(a, b)" value={String((a / g) * b)} />
        <Stat label="Divisions" value={String(steps.length)} />
        <Stat label="Coprime?" value={g === 1n ? 'yes' : 'no'} />
      </StatList>

      <div>
        <p className="mb-1 text-2xs font-semibold uppercase tracking-wider text-ink-faint">The divisions</p>
        <table className="w-full font-mono text-2xs text-ink-dim">
          <tbody>
            {steps.map((s, i) => (
              <tr key={i} className="border-t border-edge">
                <td className="py-0.5 text-right">{String(s.a)}</td>
                <td className="px-1 py-0.5">=</td>
                <td className="py-0.5 text-right text-accent">{String(s.q)}</td>
                <td className="px-1 py-0.5">×</td>
                <td className="py-0.5 text-right">{String(s.b)}</td>
                <td className="px-1 py-0.5">+</td>
                <td className={`py-0.5 text-right ${s.r === 0n ? 'text-ink' : ''}`}>{String(s.r)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div>
        <p className="mb-1 text-2xs font-semibold uppercase tracking-wider text-ink-faint">Bézout</p>
        <p className="font-mono text-2xs leading-relaxed text-ink">
          {String(a)}·({String(bezout.x)}) + {String(b)}·({String(bezout.y)}) = {String(bezout.g)}
        </p>
        <p className="mt-1 text-2xs leading-relaxed text-ink-faint">
          The same divisions read backwards. This is where a modular inverse comes from, and therefore where RSA's
          private exponent comes from.
        </p>
      </div>

      <div>
        <p className="mb-1 text-2xs font-semibold uppercase tracking-wider text-ink-faint">Continued fraction</p>
        <p className="font-mono text-2xs text-ink">
          [{cf.length ? `${cf[0]}; ${cf.slice(1).map(String).join(', ')}` : ''}]
        </p>
        <p className="mt-1 font-mono text-2xs text-ink-dim">
          {conv.map((c) => `${c.p}/${c.q}`).join('  ')}
        </p>
        <p className="mt-1 text-2xs leading-relaxed text-ink-faint">
          The quotients above, in order. Each convergent is the best rational approximation with a denominator
          that small — nothing with a smaller denominator gets closer.
        </p>
      </div>
    </div>
  );
}

function PrimeReadout({ cfg, sievePass }: { cfg: NumberTheoryConfig; sievePass: number }) {
  const n = B(Math.max(2, cfg.candidate));

  if (cfg.primeView === 'sieve') {
    const limit = Math.max(10, Math.min(2500, Math.round(cfg.sieveLimit)));
    const result = sieve(limit);
    const predicted = limit / Math.log(limit);
    return (
      <div className="space-y-3 p-3">
        <StatList>
          <Stat label="Up to" value={String(limit)} />
          <Stat label="π(x) — primes found" value={String(result.primes.length)} emphasis />
          <Stat label="x / ln x" value={predicted.toFixed(1)} />
          <Stat label="Ratio" value={(result.primes.length / predicted).toFixed(3)} />
          <Stat label="Now striking" value={`multiples of ${sievePass}`} />
        </StatList>
        <Callout kind="info">
          The prime number theorem says that ratio tends to 1, very slowly — it is still about{' '}
          {(result.primes.length / predicted).toFixed(2)} here and does not reach 1.05 until around 10¹⁰. Drag the
          limit and watch it creep.
        </Callout>
        <p className="text-2xs leading-relaxed text-ink-faint">
          The sieve starts each prime's pass at p² rather than at 2p, because everything below p² has already been
          struck by a smaller prime. That single change is what makes it fast.
        </p>
      </div>
    );
  }

  if (cfg.primeView === 'factor') {
    const f = factorise(n);
    const d = divisors(n);
    return (
      <div className="space-y-3 p-3">
        <StatList>
          <Stat label="n" value={String(n)} />
          <Stat label="Prime?" value={isPrime(n) ? 'yes' : 'no'} emphasis />
          <Stat label="τ(n) — divisors" value={String(tau(n))} />
          <Stat label="σ(n) — their sum" value={String(sigma(n))} />
          <Stat label="φ(n)" value={String(totient(n))} />
          <Stat label="μ(n)" value={String(mobius(n))} />
        </StatList>
        <div>
          <p className="mb-1 text-2xs font-semibold uppercase tracking-wider text-ink-faint">Divisors</p>
          <p className="font-mono text-2xs leading-relaxed text-ink-dim">
            {d.length <= 200 ? d.map(String).join(', ') : `${d.length} of them — too many to list`}
          </p>
        </div>
        {sigma(n) === 2n * n && (
          <Callout kind="info">
            σ(n) = 2n, so {String(n)} is a perfect number — it is the sum of its own proper divisors. Only 52 are
            known, and whether any odd one exists is open.
          </Callout>
        )}
        {f.length === 2 && f.every((x) => x.power === 1) && (
          <Callout kind="info">
            A semiprime: the product of exactly two primes. This is the shape an RSA modulus has, and factoring it
            is the only way in.
          </Callout>
        )}
      </div>
    );
  }

  const fermat = fermatTest(n, B(cfg.witnessBase));
  const mr = millerRabin(n, B(cfg.witnessBase));
  const prime = isPrime(n);
  const carmichael = isCarmichael(n);

  // How many bases actually expose a composite — the ≥3/4 guarantee, counted.
  const survey = useMemo(() => {
    if (n > 20_000n) return null;
    let fermatLiars = 0;
    let mrLiars = 0;
    let tested = 0;
    for (let a = 2n; a < n - 1n && a < 500n; a++) {
      if (gcd(a, n) !== 1n) continue;
      tested += 1;
      if (fermatTest(n, a).passes) fermatLiars += 1;
      if (!millerRabin(n, a).witness) mrLiars += 1;
    }
    return { tested, fermatLiars, mrLiars };
  }, [n]);

  return (
    <div className="space-y-3 p-3">
      <StatList>
        <Stat label="n" value={String(n)} />
        <Stat label="Actually prime?" value={prime ? 'yes' : 'no'} emphasis />
        <Stat label="n − 1 = d·2^s" value={`d = ${mr.d}, s = ${mr.s}`} />
        <Stat label={`Fermat, base ${cfg.witnessBase}`} value={fermat.passes ? 'passes' : `fails (${fermat.value})`} />
        <Stat label={`Miller–Rabin, base ${cfg.witnessBase}`} value={mr.witness ? 'composite' : 'passes'} emphasis />
      </StatList>

      <p className="text-2xs leading-relaxed text-ink">{mr.reason}</p>

      {survey && !prime && (
        <>
          <StatList>
            <Stat label="Coprime bases tried" value={String(survey.tested)} />
            <Stat label="Fooled Fermat" value={`${survey.fermatLiars} (${((100 * survey.fermatLiars) / Math.max(1, survey.tested)).toFixed(0)}%)`} />
            <Stat label="Fooled Miller–Rabin" value={`${survey.mrLiars} (${((100 * survey.mrLiars) / Math.max(1, survey.tested)).toFixed(0)}%)`} />
          </StatList>
          <Callout kind={carmichael ? 'warn' : 'info'}>
            {carmichael
              ? `${String(n)} is a Carmichael number: every base coprime to it passes Fermat's test, so no number of rounds will ever expose it. Miller–Rabin is not fooled, and that is the whole reason it replaced Fermat.`
              : `At most a quarter of bases can fool Miller–Rabin — a theorem, not an average — so k rounds leave at most a 4⁻ᵏ chance of being wrong. Fermat has no such bound.`}
          </Callout>
        </>
      )}

      {prime && (
        <Callout kind="info">
          A prime has no witnesses at all: every base passes, for every test. That is why the test is a proof of
          compositeness and only evidence of primality — until you use enough fixed bases, which below 3.3 × 10²⁴
          makes it a proof of both.
        </Callout>
      )}
    </div>
  );
}

function RsaReadout({ cfg }: { cfg: NumberTheoryConfig }) {
  const key = useMemo(() => rsaKey(B(cfg.p), B(cfg.q), B(cfg.e)), [cfg.p, cfg.q, cfg.e]);
  const cracked = useMemo(() => (key.error ? null : rsaCrack(key.n, key.e)), [key]);

  if (key.error) {
    return (
      <div className="p-3">
        <Callout kind="error">{key.error}</Callout>
        <p className="mt-2 text-2xs leading-relaxed text-ink-faint">
          Both p and q must be prime and different, and e must be coprime to λ(n) = lcm(p−1, q−1). Every one of
          those is a real constraint: break any and the decryption exponent does not exist.
        </p>
      </div>
    );
  }

  const m = mod(B(cfg.message), key.n);
  const c = rsaEncrypt(m, key);
  const back = rsaDecrypt(c, key);
  const bits = key.n.toString(2).length;

  return (
    <div className="space-y-3 p-3">
      <StatList>
        <Stat label="n = p · q" value={String(key.n)} emphasis />
        <Stat label="φ(n) = (p−1)(q−1)" value={String(key.phi)} />
        <Stat label="λ(n) = lcm(p−1, q−1)" value={String(key.lambda)} />
        <Stat label="Public key" value={`(${key.n}, ${key.e})`} />
        <Stat label="Private exponent d" value={cfg.revealPrivate ? String(key.d) : '— hidden —'} emphasis />
        <Stat label="e · d mod λ(n)" value={String((key.e * key.d) % key.lambda)} />
      </StatList>

      <p className="text-2xs leading-relaxed text-ink-faint">
        d is the inverse of e modulo λ(n), found by the extended Euclidean algorithm — the same divisions as the
        Euclid view, read backwards. That is the only step that needs the primes, and it is why knowing p and q
        breaks everything.
      </p>

      <StatList>
        <Stat label="m" value={String(m)} />
        <Stat label="c = m^e mod n" value={String(c)} emphasis />
        <Stat label="c^d mod n" value={String(back)} />
        <Stat label="Round trip" value={back === m ? 'exact' : 'FAILED'} />
      </StatList>

      {cracked && (
        <Callout kind="warn">
          Broken, instantly: n = {String(key.n)} factors as {String(cracked.p)} × {String(cracked.q)}, which gives
          d = {String(cracked.d)}. This key is {bits} bits. Real ones are 2048, and the gap is not a matter of
          waiting longer — the best known factoring algorithm is sub-exponential, so each extra bit costs more than
          the last.
        </Callout>
      )}

      <p className="text-2xs leading-relaxed text-ink-faint">
        Why it works: m^(ed) = m^(1 + kλ) = m mod n, because a^λ(n) = 1 for every unit. Euler's theorem with
        Carmichael's sharper exponent — and it holds for the non-units too, by the Chinese remainder theorem,
        which is why the round trip above is exact for every m and not just most.
      </p>
    </div>
  );
}

function PatternReadout({ cfg }: { cfg: NumberTheoryConfig }) {
  if (cfg.pattern === 'residues') {
    const p = B(Math.max(3, cfg.modulus));
    const residues = quadraticResidues(p);
    const prime = isPrime(p);
    return (
      <div className="space-y-3 p-3">
        <StatList>
          <Stat label="Modulus" value={String(p)} />
          <Stat label="Prime?" value={prime ? 'yes' : 'no'} />
          <Stat label="Squares (non-zero)" value={String(residues.filter((r) => r !== 0n).length)} emphasis />
          <Stat label="(2 | p)" value={prime ? String(legendreSymbol(2n, p)) : '—'} />
          <Stat label="(−1 | p)" value={prime ? String(legendreSymbol(p - 1n, p)) : '—'} />
        </StatList>
        <Callout kind="info">
          {prime
            ? `Exactly half the non-zero residues are squares, always — because x and −x square to the same thing and nothing else collides. −1 is a square here ${
                legendreSymbol(p - 1n, p) === 1 ? 'because' : 'only when'
              } p ≡ 1 (mod 4), which is also the condition for p to be a sum of two squares.`
            : 'For a composite modulus the squares are neither half nor evenly spread — the multiplicative structure has broken up.'}
        </Callout>
      </div>
    );
  }

  if (cfg.pattern === 'landscape') {
    return (
      <div className="space-y-3 p-3">
        <Callout kind="info">
          The rays are the point. τ(n) lies on curves because the divisor count depends on the *shape* of a
          factorisation and not its size; φ(n) has a hard upper edge along n−1 made entirely of primes, and lower
          rays at n/2, n/3, … made of the numbers divisible by 2, by 3, and so on.
        </Callout>
        <p className="text-2xs leading-relaxed text-ink-faint">
          Green marks the primes. For those, τ = 2, σ = n + 1, φ = n − 1 and ω = 1 — so they sit on the extreme
          edge of every one of these plots, which is one way of saying what a prime is.
        </p>
      </div>
    );
  }

  const count = Math.max(100, Math.round(cfg.spiralCount));
  const flags = sieve(count);
  return (
    <div className="space-y-3 p-3">
      <StatList>
        <Stat label="Integers placed" value={count.toLocaleString()} />
        <Stat label="Primes among them" value={flags.primes.length.toLocaleString()} emphasis />
        <Stat label="Density" value={`${((100 * flags.primes.length) / count).toFixed(2)}%`} />
      </StatList>
      <Callout kind="info">
        Ulam drew this on a napkin during a dull talk in 1963 and noticed the diagonals. A diagonal of the square
        spiral is a quadratic in n, so a streak is a polynomial that produces primes unusually often — and nobody
        knows why some do.
      </Callout>
      <p className="text-2xs leading-relaxed text-ink-faint">
        The even numbers make the empty diagonals: half the spiral can never hold a prime above 2, which accounts
        for the coarse texture but not for the streaks.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------- csv

export function numberTheoryCsv(tab: TabState): string | null {
  const cfg = tab.numberTheory;
  if (cfg.view === 'euclid') {
    const { steps } = euclid(B(cfg.a), B(cfg.b));
    return toCsv(['step', 'a', 'b', 'quotient', 'remainder'], steps.map((s, i) => [i + 1, String(s.a), String(s.b), String(s.q), String(s.r)]));
  }
  if (cfg.view === 'primes' && cfg.primeView === 'sieve') {
    const result = sieve(cfg.sieveLimit);
    return toCsv(['n', 'prime', 'smallest factor'], Array.from({ length: result.limit - 1 }, (_, i) => {
      const n = i + 2;
      return [n, result.prime[n] ? 1 : 0, result.prime[n] ? n : result.struckBy[n]];
    }));
  }
  if (cfg.view === 'patterns' && cfg.pattern === 'landscape') {
    const limit = Math.max(50, Math.min(4000, Math.round(cfg.spiralCount / 4)));
    return toCsv(
      ['n', 'tau', 'sigma', 'phi', 'omega', 'mobius'],
      Array.from({ length: limit }, (_, i) => {
        const n = BigInt(i + 1);
        return [i + 1, String(tau(n)), String(sigma(n)), String(totient(n)), omega(n), mobius(n)];
      }),
    );
  }
  return null;
}
