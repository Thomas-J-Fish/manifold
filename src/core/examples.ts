/* Worked examples.
 *
 * Each one is a tab, fully configured, that demonstrates something the app can
 * do and that is worth looking at on its own terms. They exist because the
 * hardest part of a tool like this is not the first plot, it is knowing what
 * the tool is for; a Lorenz attractor and a bifurcation diagram answer that
 * faster than any amount of documentation.
 */

import { makeExpression, makeParameter, makeTab, playbackSpeed, uid } from './defaults';
import { defaultValues as circuitDefaults } from './physics/circuit';
import type { CircuitElement, ElementKind, ReadingKind } from './physics/circuit';
import { FORCE_COLOURS } from './physics/forces';
import type { Body, Link, Measurement, Push, PushShape, Surface } from './physics/mechanics';
import { pieceValues, type Piece, type PieceKind } from './physics/magnets';
import { opticValues, type Optic, type OpticKind } from './physics/optics';
import type { GeoObject } from './math/geometry';
import { SERIES_COLOURS, type TabMode, type TabState } from './types';

export interface Example {
  id: string;
  /** Declared rather than inferred from `build()`, so the dialog can group the
   * list without constructing forty-five tabs to find out what they are. A
   * test checks the two agree. */
  mode: TabMode;
  title: string;
  blurb: string;
  build: () => TabState;
}

export const EXAMPLES: Example[] = [
  {
    id: 'lissajous',
    mode: 'graphing',
    title: 'Lissajous figures',
    blurb: 'A parametric curve whose shape is set by the ratio of two frequencies. Press play.',
    build: () => {
      const tab = makeTab('graphing', 'Lissajous');
      tab.expressions = [
        {
          ...makeExpression('sin(a*t + d)', 'parametric', 0),
          source2: 'sin(b*t)',
          tMin: 0,
          tMax: 2 * Math.PI,
          width: 2.2,
        },
      ];
      tab.parameters = [
        { ...makeParameter('a', 3), min: 1, max: 9, step: 1 },
        { ...makeParameter('b', 2), min: 1, max: 9, step: 1 },
        { ...makeParameter('d', 0), min: 0, max: Math.PI, step: 0.001, animated: true, period: 8 },
      ];
      tab.viewport = { xMin: -1.4, xMax: 1.4, yMin: -1.15, yMax: 1.15 };
      tab.squareAxes = true;
      tab.timeline = { ...tab.timeline, tMax: 8, playing: true };
      return tab;
    },
  },
  {
    id: 'fourier',
    mode: 'graphing',
    title: 'Fourier square wave',
    blurb: 'Partial sums of the odd-harmonic series, and the Gibbs overshoot that never goes away.',
    build: () => {
      const tab = makeTab('graphing', 'Fourier');
      tab.expressions = [
        {
          ...makeExpression(
            'sin(x) + sin(3x)/3 + sin(5x)/5 + sin(7x)/7 + sin(9x)/9 + sin(11x)/11 + sin(13x)/13',
            'function',
            0,
          ),
          width: 2.2,
          label: '7 harmonics',
        },
        {
          ...makeExpression('sin(x)', 'function', 1),
          style: 'dashed',
          width: 1.4,
          label: 'fundamental',
        },
        {
          ...makeExpression('pi/4 * sign(sin(x))', 'function', 2),
          style: 'dotted',
          width: 1.6,
          label: 'square wave',
        },
      ];
      tab.viewport = { xMin: -7, xMax: 7, yMin: -1.3, yMax: 1.3 };
      return tab;
    },
  },
  {
    id: 'cassini',
    mode: 'graphing',
    title: 'Curves that are not functions',
    blurb:
      'Two Cassini loops found by marching squares, an inequality shaded around them, and the foci marked. Push a past 1 and the loops join.',
    build: () => {
      const tab = makeTab('graphing', 'Implicit');
      tab.expressions = [
        {
          /* Cassini's definition: the product of the distances to two foci at
           * ±1 is constant, here a. Two separate loops while a < 1, joined
           * into a lemniscate at exactly a = 1, a dumbbell up to a = 2 and a
           * convex oval beyond — the whole family under one slider. */
          ...makeExpression('((x-1)^2 + y^2) * ((x+1)^2 + y^2) - a^2', 'implicit', 0),
          width: 2.4,
          label: 'Cassini oval',
        },
        {
          // Shading the *outside* leaves the ovals in clear space and still
          // shows what an inequality does: pick a side of a curve.
          ...makeExpression('x^2/4 + y^2 - 1', 'inequality', 1),
          fill: true,
          width: 1.4,
          label: 'outside the ellipse',
        },
        // Semicolons rather than newlines: the row is a single-line field, and
        // a newline in it displays as the two pairs run together.
        { ...makeExpression('-1, 0; 1, 0', 'points', 2), width: 3, label: 'foci' },
      ];
      tab.parameters = [{ ...makeParameter('a', 0.8), min: 0.2, max: 3, step: 0.001 }];
      tab.viewport = { xMin: -3, xMax: 3, yMin: -1.9, yMax: 1.9 };
      tab.squareAxes = true;
      return tab;
    },
  },
  {
    id: 'confidence',
    mode: 'statistics',
    title: 'Two-tailed critical values',
    blurb: 'The normal distribution with its 5% rejection region shaded, and the exact cut-offs.',
    build: () => {
      const tab = makeTab('statistics', 'Critical values');
      tab.statistics = {
        ...tab.statistics,
        distributionId: 'normal',
        params: { mu: 0, sigma: 1 },
        tail: 'two',
        driveBy: 'probability',
        probability: 0.05,
      };
      return tab;
    },
  },
  {
    id: 'two-sample-t',
    mode: 'statistics',
    title: 'Is the difference real?',
    blurb:
      'Two trays of plants, two fertilisers, and a Welch t-test on the yields. The means differ by 0.39; the test says how surprised to be.',
    build: () => {
      const tab = makeTab('statistics', 't-test');
      tab.statistics = {
        ...tab.statistics,
        // Small enough to read off the screen, spread wide enough that the
        // answer is not obvious by eye — which is the entire point of running
        // a test rather than looking at two bar charts.
        dataA: [5.1, 4.7, 5.4, 5.0, 4.6, 5.3, 4.9, 5.2, 4.8, 5.5, 4.4, 5.0, 5.1, 4.7],
        dataB: [5.4, 5.9, 4.8, 6.1, 5.0, 5.3, 5.7, 4.9, 5.6, 6.0, 4.7, 5.5, 5.1, 5.2],
        dataLabelA: 'Fertiliser A',
        dataLabelB: 'Fertiliser B',
        showHistogram: true,
        showKde: true,
        binRule: 'sturges',
        testId: 'twoSampleT',
        testTail: 'two',
        pooled: false,
        distributionId: 'normal',
        params: { mu: 5.2, sigma: 0.4 },
        tail: 'none',
      };
      // The data sits around 5, not around 0, so the default ±4 window would
      // open on an empty plot.
      tab.viewport = { xMin: 3.7, xMax: 6.7, yMin: -0.08, yMax: 1.35 };
      return tab;
    },
  },
  {
    id: 'binomial-normal',
    mode: 'statistics',
    title: 'Where the bell curve comes from',
    blurb:
      'Forty coin flips, biased. The binomial bars and the normal curve with the matching mean and variance, drawn on top of each other.',
    build: () => {
      const tab = makeTab('statistics', 'Binomial');
      const n = 40;
      const p = 0.35;
      tab.statistics = {
        ...tab.statistics,
        distributionId: 'binomial',
        params: { n, p },
        // np and np(1−p) exactly, so the overlay is the de Moivre–Laplace
        // approximation itself rather than a curve fitted to the bars.
        compareId: 'normal',
        compareParams: { mu: n * p, sigma: Math.sqrt(n * p * (1 - p)) },
        tail: 'right',
        driveBy: 'value',
        lower: 19,
        upper: 40,
      };
      // n p ± 4√(n p q) plus a little, so both tails of the bars are on screen.
      tab.viewport = { xMin: -1, xMax: 30, yMin: -0.012, yMax: 0.16 };
      return tab;
    },
  },
  {
    id: 'shear',
    mode: 'linear-algebra',
    title: 'A shear and its eigenvectors',
    blurb: 'Watch the unit square deform, and see which directions survive untilted.',
    build: () => {
      const tab = makeTab('linear-algebra', 'Shear');
      tab.linalg = {
        ...tab.linalg,
        view: 'transform2d',
        matrix2: [
          [1, 1],
          [0.5, 1.5],
        ],
        progress: 1,
        showEigenvectors: true,
      };
      tab.timeline = { ...tab.timeline, tMax: 6 };
      return tab;
    },
  },
  {
    id: 'planes',
    mode: 'linear-algebra',
    title: 'Three planes meeting in a point',
    blurb: 'Solve a 3×3 system by looking at it. Drag to orbit.',
    build: () => makeTab('linear-algebra', 'Planes'),
  },
  {
    id: 'rank-deficient',
    mode: 'linear-algebra',
    title: 'A matrix that loses a dimension',
    blurb:
      'Row reduction shown step by step on a singular 4×4. Rank 3, a one-dimensional null space, and a determinant of exactly zero.',
    build: () => {
      const tab = makeTab('linear-algebra', 'Rank');
      tab.linalg = {
        ...tab.linalg,
        view: 'calculator',
        // Row 4 = row 1 + row 2 + row 3, so the fourth pivot never appears and
        // elimination has to say so rather than divide by a rounding error.
        calcMatrix: [
          [2, -1, 3, 1],
          [1, 4, -2, 0],
          [3, 1, 1, 5],
          [6, 4, 2, 6],
        ],
        calcVector: [4, 3, 7, 14],
        showRrefSteps: true,
      };
      return tab;
    },
  },
  {
    id: 'gbm',
    mode: 'monte-carlo',
    title: 'Geometric Brownian motion',
    blurb: 'Five hundred price paths, a percentile fan, and the log-normal distribution they land in.',
    build: () => {
      const tab = makeTab('monte-carlo', 'Stock paths');
      tab.monteCarlo = {
        ...tab.monteCarlo,
        processId: 'gbm',
        params: { s0: 100, mu: 0.08, sigma: 0.25, T: 1 },
        paths: 800,
        steps: 252,
      };
      return tab;
    },
  },
  {
    id: 'heston',
    mode: 'monte-carlo',
    title: 'Stochastic volatility',
    blurb: 'The Heston model: volatility clusters, and the return distribution grows fat tails.',
    build: () => {
      const tab = makeTab('monte-carlo', 'Heston');
      tab.monteCarlo = {
        ...tab.monteCarlo,
        processId: 'heston',
        params: { s0: 100, v0: 0.04, mu: 0.05, kappa: 2, theta: 0.06, xi: 0.6, rho: -0.75, T: 2 },
        paths: 600,
        steps: 400,
      };
      return tab;
    },
  },
  {
    id: 'darts',
    mode: 'monte-carlo',
    title: 'Measuring an area by throwing darts',
    blurb:
      'In the panel under the paths: fifty thousand uniform points thrown at a square, and the fraction landing inside an astroid. The true area is 3π/8 = 1.1781.',
    build: () => {
      const tab = makeTab('monte-carlo', 'Astroid');
      tab.monteCarlo = {
        ...tab.monteCarlo,
        // A quiet top plot, because the darts underneath are the subject here.
        paths: 200,
        visiblePaths: 20,
        panel: 'integration',
        // A shape with no elementary "throw a dart at a circle" intuition, so
        // the estimate is genuinely doing work rather than confirming π.
        integrationRegion: 'abs(x)^(2/3) + abs(y)^(2/3) <= 1',
        integrationSamples: 50000,
        seed: 'astroid',
      };
      return tab;
    },
  },
  {
    id: 'riemann',
    mode: 'calculus',
    title: 'Riemann sums converging',
    blurb: 'Drag the rectangle count and watch the error fall. Midpoint beats left by a lot.',
    build: () => {
      const tab = makeTab('calculus', 'Riemann');
      tab.calculus = { ...tab.calculus, view: 'riemann', f: 'x^2*sin(x) + 3', a: 0, b: 6, riemannN: 8 };
      tab.viewport = { xMin: -1, xMax: 7, yMin: -12, yMax: 24 };
      return tab;
    },
  },
  {
    id: 'lotka',
    mode: 'calculus',
    title: 'Predator and prey',
    blurb: 'The Lotka–Volterra system in the phase plane: closed orbits around a centre.',
    build: () => {
      const tab = makeTab('calculus', 'Predator–prey');
      tab.calculus = {
        ...tab.calculus,
        view: 'phase',
        systemP: 'a*x - b*x*y',
        systemQ: 'c*x*y - d*y',
        odeDuration: 40,
        phaseSeeds: [
          { id: 'seed1', x: 1, y: 1, colour: '#38bdf8' },
          { id: 'seed2', x: 2, y: 1.5, colour: '#34d399' },
          { id: 'seed3', x: 3, y: 2, colour: '#fbbf24' },
        ],
      };
      tab.parameters = [
        { ...makeParameter('a', 1.1), min: 0.1, max: 3 },
        { ...makeParameter('b', 0.4), min: 0.05, max: 2 },
        { ...makeParameter('c', 0.1), min: 0.02, max: 1 },
        { ...makeParameter('d', 0.4), min: 0.05, max: 2 },
      ];
      tab.viewport = { xMin: 0, xMax: 8, yMin: 0, yMax: 6 };
      return tab;
    },
  },
  {
    id: 'lorenz',
    mode: 'calculus',
    title: 'The damped pendulum',
    blurb: 'A phase portrait with equilibria and nullclines: every trajectory spirals into rest.',
    build: () => {
      const tab = makeTab('calculus', 'Pendulum');
      tab.calculus = {
        ...tab.calculus,
        view: 'phase',
        systemP: 'y',
        systemQ: '-sin(x) - 0.25*y',
        odeDuration: 30,
      };
      tab.viewport = { xMin: -8, xMax: 8, yMin: -4, yMax: 4 };
      return tab;
    },
  },
  {
    id: 'bifurcation',
    mode: 'dynamics',
    title: 'Route to chaos',
    blurb: 'The logistic map’s period-doubling cascade, with the Lyapunov exponent underneath.',
    build: () => makeTab('dynamics', 'Bifurcation'),
  },
  {
    id: 'mandelbrot',
    mode: 'dynamics',
    title: 'The Mandelbrot set',
    blurb: 'Smooth-coloured escape times. Scroll to zoom — it keeps going.',
    build: () => {
      const tab = makeTab('dynamics', 'Mandelbrot');
      tab.dynamics = { ...tab.dynamics, view: 'fractal', fractalKind: 'mandelbrot' };
      return tab;
    },
  },
  {
    id: 'julia',
    mode: 'dynamics',
    title: 'A Julia set on the boundary',
    blurb:
      'The same iteration as the Mandelbrot set, with c held fixed instead of the starting point. This c sits on the edge, where the set is a dendrite.',
    build: () => {
      const tab = makeTab('dynamics', 'Julia');
      tab.dynamics = {
        ...tab.dynamics,
        view: 'fractal',
        fractalKind: 'julia',
        // Misiurewicz point −0.1011 + 0.9563i: strictly preperiodic, so the
        // filled set has empty interior and the picture is all boundary.
        juliaRe: -0.1011,
        juliaIm: 0.9563,
        fractalCentreX: 0,
        fractalCentreY: 0,
        fractalScale: 1.6,
        maxIterations: 400,
        colourPeriod: 24,
      };
      return tab;
    },
  },
  {
    id: 'dipole',
    mode: 'fields',
    title: 'A vector field with a source and a sink',
    blurb: 'Streamlines and particle advection over a field you can edit.',
    build: () => {
      const tab = makeTab('fields', 'Dipole');
      tab.fields = {
        ...tab.fields,
        p: '(x-1)/((x-1)^2 + y^2)^1.5 - (x+1)/((x+1)^2 + y^2)^1.5',
        q: 'y/((x-1)^2 + y^2)^1.5 - y/((x+1)^2 + y^2)^1.5',
        display: 'particles',
        scalarOverlay: 'magnitude',
      };
      tab.viewport = { xMin: -3, xMax: 3, yMin: -1.9, yMax: 1.9 };
      tab.timeline = { ...tab.timeline, playing: true, tMax: 30 };
      return tab;
    },
  },
  {
    id: 'wave',
    mode: 'fields',
    title: 'A plucked string',
    blurb: 'The wave equation solved by finite differences, played back over time.',
    build: () => {
      const tab = makeTab('fields', 'Wave');
      tab.fields = {
        ...tab.fields,
        view: 'wave1d',
        coefficient: 1,
        initialCondition: 'exp(-140*(x-0.35)^2)',
        pdeDuration: 3,
      };
      tab.timeline = { ...tab.timeline, playing: true, tMax: 3 };
      return tab;
    },
  },
  {
    id: 'heat-bar',
    mode: 'fields',
    title: 'Heat leaking out of a bar',
    blurb:
      'Two hot spots diffusing into each other with the ends insulated, so nothing escapes. The bar ends up flat at 0.142 — the average of where it started, to three figures.',
    build: () => {
      const tab = makeTab('fields', 'Heat');
      tab.fields = {
        ...tab.fields,
        view: 'heat1d',
        coefficient: 0.02,
        // Neumann ends conserve the integral exactly, so the final temperature
        // is the mean of the initial one — a number you can check by eye.
        boundary: 'neumann',
        initialCondition: 'exp(-400*(x-0.25)^2) + 0.6*exp(-400*(x-0.7)^2)',
        pdeDuration: 4,
        pdeFrames: 200,
      };
      tab.viewport = { xMin: -0.05, xMax: 1.05, yMin: -0.15, yMax: 1.2 };
      tab.timeline = { ...tab.timeline, playing: true, tMax: 4 };
      return tab;
    },
  },
  {
    id: 'stopping-distance',
    mode: 'graphing',
    title: 'Stopping distance',
    blurb:
      'Thinking, braking and stopping distance against speed, with named axes and values that follow the sliders. Double the speed and the braking distance goes up four times.',
    build: () => {
      const tab = makeTab('graphing', 'Stopping distance');
      const [thinking, braking] = ['r*x', 'x^2/(2*b)'];
      const [, blue, green, amber] = SERIES_COLOURS;
      const guide = { ...makeExpression('v', 'parametric', 0), colour: '#94a3b8', width: 1.4, style: 'dashed' as const };
      const at = (rule: string, colour: string) => ({
        ...makeExpression('v', 'label', 0),
        source2: rule.replace(/x/g, 'v'),
        label: '',
        dot: true,
        colour,
      });
      // The values are listed away from the curves, which at low speeds are
      // too close together to label where they are.
      const line = (y: number, label: string, colour: string) => ({
        ...makeExpression('5', 'label', 0),
        source2: String(y),
        label,
        colour,
      });
      const curve = (rule: string, label: string, colour: string, width = 2.2) => ({
        ...makeExpression(rule, 'function', 0),
        from: '0',
        to: '40',
        label,
        colour,
        width,
      });
      tab.expressions = [
        curve(`${thinking} + ${braking}`, 'stopping distance', green, 3),
        curve(braking, 'braking distance', amber),
        curve(thinking, 'thinking distance', blue),
        { ...guide, source2: 't*(r*v + v^2/(2*b))', tMin: 0, tMax: 1, inKey: false },
        at(`${thinking} + ${braking}`, green),
        at(braking, amber),
        at(thinking, blue),
        line(116, 'at {v} m/s', '#e2e8f0'),
        line(109, 'thinking {r*v} m', blue),
        line(102, 'braking {v^2/(2*b)} m', amber),
        line(95, 'stopping {r*v + v^2/(2*b)} m', green),
      ];
      tab.parameters = [
        { ...makeParameter('v', 20), meaning: 'speed (m/s)', min: 1, max: 40, step: 0.5 },
        { ...makeParameter('r', 0.7), meaning: 'reaction time (s)', min: 0.2, max: 2, step: 0.05 },
        { ...makeParameter('b', 6.5), meaning: 'braking deceleration (m/s^2)', min: 1, max: 9, step: 0.1 },
      ];
      tab.axes = { ...tab.axes, xName: 'speed (m/s)', yName: 'distance (m)', key: 'top-left' };
      tab.viewport = { xMin: -2, xMax: 42, yMin: -8, yMax: 160 };
      return tab;
    },
  },
  {
    id: 'geometric-series',
    mode: 'graphing',
    title: 'A series that settles',
    blurb:
      'The terms of a geometric sequence and their running total, closing in on a ÷ (1 − r). The nearer r is to 1, the longer it takes.',
    build: () => {
      const tab = makeTab('graphing', 'Geometric series');
      tab.expressions = [
        {
          ...makeExpression('a*r^(n-1)', 'sequence', 1),
          tMax: 20,
          label: 'each term',
        },
        {
          ...makeExpression('a*r^(n-1)', 'sequence', 2),
          tMax: 20,
          runningTotal: true,
          joined: true,
          width: 1.6,
          label: 'total so far',
        },
        {
          ...makeExpression('a/(1-r)', 'function', 3),
          from: '0',
          to: '21',
          style: 'dashed',
          label: 'a ÷ (1 − r) = {a/(1-r)}',
        },
      ];
      tab.parameters = [
        { ...makeParameter('a', 12), meaning: 'first term', min: 1, max: 20, step: 1 },
        { ...makeParameter('r', 0.75), meaning: 'common ratio', min: -0.95, max: 0.95, step: 0.05 },
      ];
      tab.axes = { ...tab.axes, xName: 'n', yName: 'value' };
      tab.viewport = { xMin: -0.5, xMax: 21, yMin: -4, yMax: 70 };
      return tab;
    },
  },
  {
    id: 'gradient-uncertainty',
    mode: 'fitting',
    title: 'The uncertainty in a gradient',
    blurb:
      'A spring loaded a newton at a time, read to the nearest 3 mm. The steepest and shallowest lines through every error bar say how well its stiffness is known.',
    build: () => {
      const tab = makeTab('fitting', 'Spring');
      tab.fitting = {
        ...tab.fitting,
        columns: ['force (N)', 'extension (cm)'],
        rows: [[1, 2.1], [2, 3.9], [3, 6.2], [4, 7.9], [5, 10.1], [6, 12.1]],
        xColumn: 0,
        yColumn: 1,
        model: 'linear',
        showResiduals: false,
        showBand: false,
        yErrorFixed: 0.3,
        showExtremes: true,
        pointShape: 'cross',
        sourceName: 'made-up readings',
      };
      tab.axes = { ...tab.axes, key: 'top-left' };
      return tab;
    },
  },
  {
    id: 'regression',
    mode: 'fitting',
    title: 'Fitting a logistic curve',
    blurb: 'Noisy adoption data, a nonlinear fit by Levenberg–Marquardt, and its residuals.',
    build: () => {
      const tab = makeTab('fitting', 'Logistic fit');
      const rows: (number | string)[][] = [];
      // A deterministic pseudo-noise so the example is identical every time it
      // is opened — an example that looks different on each load is confusing.
      for (let i = 0; i < 40; i++) {
        const x = i * 0.35;
        const truth = 14 / (1 + Math.exp(-0.9 * (x - 6.5)));
        const noise = Math.sin(i * 12.9898) * 43758.5453;
        rows.push([Number(x.toFixed(3)), Number((truth + (noise - Math.floor(noise) - 0.5) * 1.6).toFixed(4))]);
      }
      tab.fitting = {
        ...tab.fitting,
        columns: ['x', 'y'],
        rows,
        xColumn: 0,
        yColumn: 1,
        model: 'nonlinear',
        nonlinearId: 'logistic',
        sourceName: 'example data',
      };
      return tab;
    },
  },
  {
    id: 'michaelis',
    mode: 'fitting',
    title: 'Enzyme kinetics',
    blurb:
      'Reaction rate against substrate concentration. Levenberg–Marquardt recovers Vmax = 2.35 and Km = 0.77 from data generated at 2.4 and 0.8, and leaves residuals with no structure in them.',
    build: () => {
      const tab = makeTab('fitting', 'Kinetics');
      const rows: (number | string)[][] = [];
      const vmax = 2.4;
      const km = 0.8;
      // Concentrations spaced geometrically, as an assay actually runs them:
      // most of the information about Km is at the low end.
      for (let i = 0; i < 22; i++) {
        const s = 0.06 * Math.pow(1.3, i);
        const v = (vmax * s) / (km + s);
        rows.push([Number(s.toFixed(4)), Number((v + wobble(i, 3) * 0.16).toFixed(4))]);
      }
      tab.fitting = {
        ...tab.fitting,
        columns: ['[S] / mM', 'v / µM s⁻¹'],
        rows,
        xColumn: 0,
        yColumn: 1,
        model: 'nonlinear',
        nonlinearId: 'michaelis',
        showResiduals: true,
        sourceName: 'assay',
      };
      return tab;
    },
  },
  {
    id: 'cubic-calibration',
    mode: 'fitting',
    title: 'Choosing the right degree',
    blurb:
      'A cubic through a sensor calibration, with the 95% band and the residuals below. Drop to degree 1 and the residuals grow a visible arch.',
    build: () => {
      const tab = makeTab('fitting', 'Calibration');
      const rows: (number | string)[][] = [];
      for (let i = 0; i < 34; i++) {
        const x = -3 + i * 0.2;
        const truth = 0.42 * x ** 3 - 1.1 * x ** 2 - 2 * x + 9;
        rows.push([Number(x.toFixed(3)), Number((truth + wobble(i, 7) * 1.9).toFixed(4))]);
      }
      tab.fitting = {
        ...tab.fitting,
        columns: ['reading', 'true value'],
        rows,
        xColumn: 0,
        yColumn: 1,
        model: 'polynomial',
        degree: 3,
        showResiduals: true,
        showBand: true,
        confidence: 0.95,
        sourceName: 'calibration run',
      };
      return tab;
    },
  },

  // ---------------------------------------------------------------- mechanics

  {
    id: 'double-pendulum',
    mode: 'mechanics',
    title: 'Double pendulum',
    blurb: 'Two rods, no closed-form solution, and a trail that never repeats. Press play.',
    build: () => {
      const tab = makeTab('mechanics', 'Double pendulum');
      /* Released with both rods near horizontal, which is the high-energy
       * regime where the motion is unmistakably chaotic. Hung at a modest
       * angle the same pendulum is only weakly so — the trajectories still
       * separate, but slowly enough that the example looks merely wobbly
       * rather than making its point. */
      const bodies: Body[] = [
        mechAnchor('pivot', 0, 2.2, 'Pivot'),
        mass('m1', 1.4, 2.2, 1, 'Upper', 0),
        mass('m2', 2.6, 2.35, 1.2, 'Lower', 1),
      ];
      tab.mechanics = {
        ...tab.mechanics,
        world: {
          ...tab.mechanics.world,
          bodies,
          links: [rod('r1', 'pivot', 'm1', 'Upper rod'), rod('r2', 'm1', 'm2', 'Lower rod')],
          surfaces: [],
          pulleys: [],
          // The lowest either of them can hang, so no store is ever negative.
          datum: -0.5,
        },
        measurements: [
          probe('p1', 'angle', 'r1', 0),
          probe('p2', 'angle', 'r2', 1),
          probe('p3', 'stores', '', 2),
        ],
        showTrails: true,
        showForces: false,
      };
      tab.viewport = { xMin: -3.6, xMax: 3.6, yMin: -3.4, yMax: 3.4 };
      tab.timeline = { ...tab.timeline, tMax: 30, playing: true };
      return tab;
    },
  },
  {
    id: 'block-on-a-slope',
    mode: 'mechanics',
    title: 'Block on a slope',
    blurb: 'Raise μ past tan α and the block stops sliding. The panel says exactly where that is.',
    build: () => {
      const tab = makeTab('mechanics', 'Slope');
      const ramp: Surface = {
        id: 'ramp',
        // Long enough that the block is still on it when the timeline ends.
        x0: -4.6,
        y0: 3.1,
        x1: 4.6,
        y1: -0.9,
        muK: 0.25,
        muS: 0.3,
        restitution: 0,
        flip: false,
        label: 'Ramp',
        colour: '#94a3b8',
      };
      /* One radius clear of the surface along its *upward* normal.
       *
       * The sign matters and is easy to get backwards: the engine takes the
       * left normal (−dy, dx) and flips it so it points up. Using the other
       * one puts the block underneath the ramp, where it spends the first
       * step being shoved out — which shows up as a spike on the normal-force
       * trace and an energy jump at t = 0. */
      const dx = ramp.x1 - ramp.x0;
      const dy = ramp.y1 - ramp.y0;
      const len = Math.hypot(dx, dy);
      let nx = -dy / len;
      let ny = dx / len;
      if (ny < 0) {
        nx = -nx;
        ny = -ny;
      }
      const t = 0.08;
      const block = mass('block', ramp.x0 + dx * t + nx * 0.2, ramp.y0 + dy * t + ny * 0.2, 2, 'Block', 0);
      block.radius = 0.2;
      tab.mechanics = {
        ...tab.mechanics,
        world: { ...tab.mechanics.world, bodies: [block], links: [], surfaces: [ramp], pulleys: [], datum: -0.9 },
        measurements: [probe('p1', 'speed', 'block', 0), probe('p2', 'normal', 'block', 1), probe('p3', 'friction', 'block', 2)],
        showForces: true,
      };
      tab.viewport = { xMin: -5.4, xMax: 5.4, yMin: -2.6, yMax: 4 };
      tab.timeline = { ...tab.timeline, tMax: 3.2, playing: true };
      return tab;
    },
  },
  {
    id: 'damped-spring',
    mode: 'mechanics',
    title: 'Damped mass on a spring',
    blurb: 'The analytic solution drawn over the simulation. Raise the damping to critical and the wobble vanishes.',
    build: () => {
      const tab = makeTab('mechanics', 'Spring');
      const anchor = mechAnchor('top', 0, 3, 'Support');
      const bob = mass('bob', 0, 0.6, 1.2, 'Mass', 0);
      const spring: Link = {
        id: 'spring',
        kind: 'spring',
        a: 'top',
        b: 'bob',
        length: 1.4,
        stiffness: 70,
        damping: 1.2,
        label: 'Spring',
        colour: '#38bdf8',
      };
      tab.mechanics = {
        ...tab.mechanics,
        world: { ...tab.mechanics.world, bodies: [anchor, bob], links: [spring], surfaces: [], pulleys: [] },
        measurements: [probe('p1', 'y', 'bob', 0), probe('p2', 'force', 'spring', 1)],
        showForces: true,
      };
      tab.viewport = { xMin: -2.4, xMax: 2.4, yMin: -1.2, yMax: 3.6 };
      tab.timeline = { ...tab.timeline, tMax: 12, playing: true };
      return tab;
    },
  },
  {
    id: 'atwood',
    mode: 'mechanics',
    title: 'Atwood machine',
    blurb: 'Two masses over a peg. Change either mass and watch a = g(m₁−m₂)/(m₁+m₂) hold.',
    build: () => {
      const tab = makeTab('mechanics', 'Atwood');
      /* Both hanging directly below the peg, which is what makes this an
       * Atwood machine rather than a rope over a nail — and far enough below
       * it that the rising mass does not reach the peg before the timeline
       * ends. At a = 1.96 m/s² the light one climbs 2.2 m in the 1.5 s the
       * clock runs, so 3 m of clearance is comfortable. */
      const heavy = mass('heavy', -0.32, -1.2, 3, 'Heavy', 0);
      const light = mass('light', 0.32, -3.2, 2, 'Light', 1);
      tab.mechanics = {
        ...tab.mechanics,
        world: {
          ...tab.mechanics.world,
          bodies: [heavy, light],
          links: [],
          surfaces: [],
          pulleys: [
            {
              id: 'peg',
              x: 0,
              y: 2.4,
              a: 'heavy',
              b: 'light',
              length: null,
              radius: 0.24,
              label: 'Pulley',
              colour: '#94a3b8',
            },
          ],
          datum: -3.4,
        },
        measurements: [probe('p1', 'vy', 'heavy', 0), probe('p2', 'force', 'peg', 1)],
        showForces: true,
        showTrails: false,
      };
      tab.viewport = { xMin: -3.2, xMax: 3.2, yMin: -4.4, yMax: 3.2 };
      tab.timeline = { ...tab.timeline, tMax: 1.5, playing: true };
      return tab;
    },
  },
  {
    id: 'bouncing-ball',
    mode: 'mechanics',
    title: 'Bouncing ball',
    blurb: 'Each bounce returns to e² of the last height. Set e to 1 and it never settles.',
    build: () => {
      const tab = makeTab('mechanics', 'Bounce');
      const ball = mass('ball', -2, 3, 0.5, 'Ball', 0);
      ball.vx = 1.6;
      ball.radius = 0.16;
      const floor: Surface = {
        id: 'floor',
        x0: -4,
        y0: 0,
        x1: 6,
        y1: 0,
        muK: 0.08,
        muS: 0.1,
        restitution: 0.75,
        flip: false,
        label: 'Floor',
        colour: '#94a3b8',
      };
      tab.mechanics = {
        ...tab.mechanics,
        world: { ...tab.mechanics.world, bodies: [ball], links: [], surfaces: [floor], pulleys: [] },
        measurements: [probe('p1', 'y', 'ball', 0), probe('p2', 'thermal', '', 1)],
        showTrails: true,
        showForces: false,
      };
      tab.viewport = { xMin: -4.2, xMax: 6.2, yMin: -1, yMax: 4 };
      tab.timeline = { ...tab.timeline, tMax: 10, playing: true };
      return tab;
    },
  },

  {
    id: 'colliding-trolleys',
    mode: 'mechanics',
    title: 'Colliding trolleys',
    blurb: 'Momentum before and after, set out as a table. Slide e from 1 to 0 and only the kinetic energy changes.',
    build: () => {
      const tab = makeTab('mechanics', 'Trolleys');
      const a = mass('a', -2.6, 0.4, 2, 'A', 1);
      const b = mass('b', 2, 0.4, 1, 'B', 2);
      for (const body of [a, b]) {
        body.radius = 0.4;
        body.shape = 'block';
      }
      a.vx = 3;
      b.vx = -1;
      const track: Surface = {
        id: 'track',
        x0: -4,
        y0: 0,
        x1: 6,
        y1: 0,
        muK: 0,
        muS: 0,
        restitution: 0,
        flip: false,
        label: 'Track',
        colour: '#94a3b8',
      };
      tab.mechanics = {
        ...tab.mechanics,
        world: { ...tab.mechanics.world, bodies: [a, b], links: [], surfaces: [track], pulleys: [], bounce: 0.5, datum: 0.4 },
        measurements: [probe('p1', 'px', 'a', 1), probe('p2', 'px', 'b', 2), probe('p3', 'totalPx', '', 0)],
        showForces: false,
        showVelocities: true,
        showTrails: false,
      };
      tab.viewport = { xMin: -4, xMax: 6, yMin: -3.2, yMax: 3.8 };
      tab.timeline = { ...tab.timeline, tMax: 2.4, playing: true, speed: 0.5 };
      return tab;
    },
  },
  {
    id: 'overstretched-spring',
    mode: 'mechanics',
    title: 'A spring stretched too far',
    blurb: 'Force against extension, out and back. Keep the pull under 8 N and it is one straight line.',
    build: () => {
      const tab = makeTab('mechanics', 'Overstretched');
      const clamp = mechAnchor('clamp', 0, 0.45, 'Clamp');
      clamp.radius = 0.03;
      const end = mass('end', 0, -0.05, 0.05, 'End', 0);
      end.radius = 0.04;
      const spring: Link = {
        id: 'spring',
        kind: 'spring',
        a: 'clamp',
        b: 'end',
        length: 0.5,
        stiffness: 40,
        damping: 0.3,
        limit: 8,
        label: 'Spring',
        colour: '#cbd5e1',
      };
      tab.mechanics = {
        ...tab.mechanics,
        world: {
          ...tab.mechanics.world,
          // No weight, so that the pull is the only thing stretching it.
          gravity: 0,
          bodies: [clamp, end],
          links: [spring],
          surfaces: [],
          pulleys: [],
          pushes: [pull('end', 13, 270, 'pulse', 0, 10)],
        },
        measurements: [probe('p1', 'extension', 'spring', 1), probe('p2', 'force', 'spring', 0)],
        plotMode: 'phase',
        phaseX: 'p1',
        phaseY: 'p2',
        showTrails: false,
        showValues: false,
      };
      tab.viewport = { xMin: -1.2, xMax: 1.2, yMin: -1.15, yMax: 0.65 };
      tab.timeline = { ...tab.timeline, tMax: 10, playing: true };
      return tab;
    },
  },
  {
    id: 'driven-to-resonance',
    mode: 'mechanics',
    title: 'Driven to resonance',
    blurb: 'A small push, repeated at the right moment. Move the frequency off 1.3 Hz and it barely stirs.',
    build: () => {
      const tab = makeTab('mechanics', 'Resonance');
      const wall = mechAnchor('wall', -2, 0, 'Wall');
      const block = mass('block', 0, 0, 0.6, 'Block', 0);
      block.radius = 0.2;
      block.shape = 'block';
      const spring: Link = {
        id: 'spring',
        kind: 'spring',
        a: 'wall',
        b: 'block',
        length: null,
        stiffness: 40,
        damping: 0.5,
        label: 'Spring',
        colour: '#cbd5e1',
      };
      tab.mechanics = {
        ...tab.mechanics,
        world: {
          ...tab.mechanics.world,
          gravity: 0,
          bodies: [wall, block],
          links: [spring],
          surfaces: [],
          pulleys: [],
          pushes: [{ ...pull('block', 3, 0, 'repeat', 0, null), frequency: 1.3 }],
        },
        measurements: [probe('p1', 'x', 'block', 0), probe('p2', 'push', 'block', 1)],
        showTrails: false,
      };
      tab.viewport = { xMin: -2.6, xMax: 2.6, yMin: -1.8, yMax: 1.8 };
      tab.timeline = { ...tab.timeline, tMax: 15, playing: true };
      return tab;
    },
  },

  // ---------------------------------------------------------------- circuits

  // ------------------------------------------------------ magnets and charges

  {
    id: 'let-the-magnets-go',
    mode: 'magnets',
    title: 'Let the magnets go',
    blurb: 'Press play and the right-hand magnet snaps across. Turn it round in the panel and it is thrown off instead.',
    build: () => {
      const tab = makeTab('magnets', 'Two magnets');
      tab.magnets = { ...tab.magnets, dials: [{ id: 'm2.x', min: 3.5, max: 9 }, { id: 'm2.angle', min: 0, max: 180 }] };
      tab.timeline = { ...tab.timeline, tMax: 1.2, mode: 'once' };
      return tab;
    },
  },
  {
    id: 'iron-in-a-solenoid',
    mode: 'magnets',
    title: 'What an iron core does',
    blurb: 'A coil is a bar magnet you can switch off. Turn the core on and watch how many more lines come out of the ends.',
    build: () => {
      const tab = makeTab('magnets', 'Solenoid');
      tab.magnets = {
        ...tab.magnets,
        pieces: [
          board('s1', 'coil', 0, 0, 'Solenoid', { length: 9, width: 3.4, turns: 100, current: 2 }),
          board('c1', 'compass', 8.5, 0, 'Compass'),
        ],
        dials: [{ id: 's1.current', min: -5, max: 5 }, { id: 's1.core', min: null, max: null }],
        lineScale: 6e-6,
        showForces: false,
      };
      return tab;
    },
  },
  {
    id: 'two-plates',
    mode: 'magnets',
    title: 'Between two charged plates',
    blurb: 'Even in the middle, bulging at the edges. The dashed lines are a fixed number of volts apart; drag the test charge across them.',
    build: () => {
      const tab = makeTab('magnets', 'Plates');
      const plate = (id: string, y: number, charge: number) => ({ id, kind: 'plate' as const, x: 0, y, angle: 0, free: false, label: charge > 0 ? 'Upper plate' : 'Lower plate', values: { charge, length: 12 } });
      tab.magnets = {
        ...tab.magnets,
        view: 'charges',
        charges: [plate('p1', 2.5, 60), plate('p2', -2.5, -60), { id: 'q', kind: 'probe', x: -2, y: 0, angle: 0, free: false, label: 'Test charge', values: { charge: 1 } }],
        lines: 24,
        showPotential: true,
      };
      return tab;
    },
  },
  {
    id: 'charged-until-it-sparks',
    mode: 'magnets',
    title: 'Charged until it sparks',
    blurb: 'A dome fills with charge until the air in the gap gives way. Widen the gap and it waits longer for a bigger spark.',
    build: () => {
      const tab = makeTab('magnets', 'Dome');
      tab.magnets = { ...tab.magnets, view: 'spark', lines: 16, dials: [{ id: 'spark.gap', min: 1, max: 10 }] };
      tab.timeline = { ...tab.timeline, tMax: 6, speed: 1, playing: true };
      return tab;
    },
  },

  // ------------------------------------------------------------------ machines

  {
    id: 'motor-and-its-split-ring',
    mode: 'machines',
    title: 'A motor, and why it needs a split ring',
    blurb: 'It winds itself up to speed. Change the contacts to slip rings and it only rocks to and fro.',
    build: () => {
      const tab = makeTab('machines', 'Motor');
      tab.machines = { ...tab.machines, dials: [{ id: 'coil.voltage', min: -6, max: 6 }, { id: 'coil.load', min: 0, max: 10 }] };
      tab.timeline = { ...tab.timeline, playing: true };
      return tab;
    },
  },
  {
    id: 'alternator',
    mode: 'machines',
    title: 'The same coil as a generator',
    blurb: 'Turn it by hand and it gives ac. Its voltage is greatest when the coil lies flat along the field, and nothing when it stands across.',
    build: () => {
      const tab = makeTab('machines', 'Alternator');
      tab.machines = {
        ...tab.machines,
        choices: { ...tab.machines.choices, 'coil.drive': 'generator', 'coil.contacts': 'slip' },
        charted: ['coil.output', 'coil.flux'],
        dials: [{ id: 'coil.speed', min: 0, max: 3 }],
      };
      tab.timeline = { ...tab.timeline, tMax: 2, speed: 0.5, playing: true };
      return tab;
    },
  },
  {
    id: 'magnet-through-a-coil',
    mode: 'machines',
    title: 'A magnet through a coil',
    blurb: 'One way going in, the other way coming out, and always pushed back. Break the circuit and nothing holds it.',
    build: () => {
      const tab = makeTab('machines', 'Induction');
      tab.machines = {
        ...tab.machines,
        view: 'induce',
        choices: { ...tab.machines.choices, 'induce.motion': 'through' },
        charted: ['induce.voltage', 'induce.push'],
        dials: [{ id: 'induce.speed', min: 10, max: 60 }],
      };
      tab.timeline = { ...tab.timeline, tMax: 1.4, speed: 0.2, playing: true };
      return tab;
    },
  },
  {
    id: 'transformer-on-a-battery',
    mode: 'machines',
    title: 'Why a transformer needs ac',
    blurb: 'Connect it to a battery and there is one short pulse, then nothing at all. Change the supply back to alternating to see it work.',
    build: () => {
      const tab = makeTab('machines', 'Transformer');
      tab.machines = { ...tab.machines, view: 'transformer', choices: { ...tab.machines.choices, 'transformer.supply': 'dc' } };
      tab.timeline = { ...tab.timeline, tMax: 0.1, speed: 0.01, playing: true };
      return tab;
    },
  },
  {
    id: 'national-grid',
    mode: 'machines',
    title: 'Four hundred thousand volts',
    blurb: 'Send twenty megawatts at any voltage you like, and see what is left at the other end.',
    build: () => {
      const tab = makeTab('machines', 'Grid');
      tab.machines = { ...tab.machines, view: 'grid', values: { ...tab.machines.values, 'grid.line': 50 }, dials: [{ id: 'grid.line', min: 25, max: 400 }, { id: 'grid.power', min: 1, max: 50 }] };
      tab.timeline = { ...tab.timeline, tMax: 10, speed: 1, playing: true };
      return tab;
    },
  },

  // ---------------------------------------------------------------- vectors

  {
    id: 'two-forces-and-their-resultant',
    mode: 'geometry',
    title: 'Two forces and their resultant',
    blurb: 'Drag the end of either arrow. The red one is what they come to together, measured and all.',
    build: () => {
      const tab = makeTab('geometry', 'Forces');
      const object = (id: string, kind: GeoObject['kind'], parents: string[], colour: string, more: Partial<GeoObject> = {}): GeoObject => ({ id, kind, parents, colour, label: '', visible: true, ...more });
      tab.geometry = {
        ...tab.geometry,
        view: 'measure',
        unit: 'N',
        snap: 0.5,
        objects: [
          object('o', 'point', [], '#94a3b8', { x: -3, y: -2, label: 'O' }),
          object('a', 'point', [], '#34d399', { x: 1, y: -2 }),
          object('b', 'point', [], '#fbbf24', { x: 0, y: 1 }),
          object('f', 'vector', ['o', 'a'], '#34d399', { label: 'F' }),
          object('g', 'vector', ['o', 'b'], '#fbbf24', { label: 'G' }),
          object('moved', 'translate', ['g', 'o', 'a'], '#fbbf24', { dashed: true }),
          object('r', 'resultant', ['f', 'g'], '#f87171', { label: 'R' }),
          object('fl', 'length', ['f'], '#34d399'),
          object('gl', 'length', ['g'], '#fbbf24'),
          object('rl', 'length', ['r'], '#f87171'),
        ],
      };
      tab.viewport = { xMin: -5, xMax: 7, yMin: -3.5, yMax: 4.5 };
      return tab;
    },
  },

  // -------------------------------------------------------------------- rays

  {
    id: 'light-trapped-in-glass',
    mode: 'rays',
    title: 'Light trapped in glass',
    blurb: 'Turn up the angle. The ray leaving skims lower and lower, and past 41.8° there is no way out: all of it is reflected.',
    build: () => {
      const tab = makeTab('rays', 'Total reflection');
      tab.rays = {
        ...tab.rays,
        // Shone straight through the curved side at the middle of the flat one.
        optics: [bench('box', 'box', 9 * Math.sin((35 * Math.PI) / 180), -9 * Math.cos((35 * Math.PI) / 180), 125, 'Ray box'), bench('half', 'half', 0, 0, 90, 'Glass', { radius: 5 })],
        dials: [{ id: 'box.incidence', min: 0, max: 80 }],
        showPartial: true,
      };
      return tab;
    },
  },
  {
    id: 'white-light-in-a-prism',
    mode: 'rays',
    title: 'White light through a prism',
    blurb: 'Violet is slowed a little more than red, so it is bent a little more, twice.',
    build: () => {
      const tab = makeTab('rays', 'Prism');
      tab.rays = {
        ...tab.rays,
        optics: [bench('box', 'box', -9, -2.2, 18, 'Ray box', { white: 1 }), bench('prism', 'prism', 0, 0, 0, 'Prism', { index: 1.62, length: 9 })],
        dials: [{ id: 'prism.index', min: 1, max: 2 }],
        showAngles: false,
      };
      return tab;
    },
  },
  {
    id: 'why-light-bends',
    mode: 'rays',
    title: 'Why light bends',
    blurb: 'One end of each crest reaches the glass first and is slowed first, so the crest swings round. Nothing else is going on.',
    build: () => {
      const tab = makeTab('rays', 'Wavefronts');
      tab.rays = {
        ...tab.rays,
        optics: [bench('box', 'box', -6.6, 6.6, -45, 'Ray box', { width: 4 }), bench('block', 'block', 0, -4.5, 0, 'Glass', { length: 26, width: 11 })],
        dials: [{ id: 'block.index', min: 1, max: 2.5 }],
        showAngles: false,
        showFronts: true,
      };
      tab.timeline = { ...tab.timeline, playing: true };
      return tab;
    },
  },
  {
    id: 'magnifying-glass',
    mode: 'rays',
    title: 'A magnifying glass, and then a projector',
    blurb: 'Held close, the image is upright and larger. Drag the object back through the focus and it turns over and becomes real.',
    build: () => {
      const tab = makeTab('rays', 'Lens');
      tab.rays = {
        ...tab.rays,
        view: 'lens',
        values: { ...tab.rays.values, 'lens.focal': 12, 'lens.object': 7, 'lens.height': 3 },
        dials: [{ id: 'lens.object', min: 2, max: 30 }],
      };
      return tab;
    },
  },
  {
    id: 'red-in-green-light',
    mode: 'rays',
    title: 'A red thing in green light',
    blurb: 'There is no red for it to reflect, so it looks black. Try every other light on it.',
    build: () => {
      const tab = makeTab('rays', 'Colour');
      tab.rays = { ...tab.rays, view: 'colour', choices: { ...tab.rays.choices, 'colour.source': 'green', 'colour.surface': 'red' } };
      return tab;
    },
  },
  {
    id: 'the-core-is-liquid',
    mode: 'rays',
    title: 'How we know the core is liquid',
    blurb: 'S waves cannot cross a liquid, and half the world never feels them. A hundred times faster than life.',
    build: () => {
      const tab = makeTab('rays', 'Earthquake');
      tab.rays = { ...tab.rays, view: 'earth', showNames: true, dials: [{ id: 'earth.station', min: 5, max: 180 }] };
      tab.timeline = { ...tab.timeline, tMax: 1600, speed: 100, mode: 'once', playing: true };
      return tab;
    },
  },

  // ------------------------------------------------------------------- forces

  {
    id: 'make-it-balance',
    mode: 'forces',
    title: 'Make it balance',
    blurb: 'Four newtons on one side, three on the other. Find the place for the three, and press play to see if you have.',
    build: () => {
      const tab = makeTab('forces', 'Beam');
      tab.forces = { ...tab.forces, values: { ...tab.forces.values, 'beam.rightAt': 25 }, dials: [{ id: 'beam.rightAt', min: 0, max: 50 }, { id: 'beam.right', min: 0, max: 10 }] };
      tab.timeline = { ...tab.timeline, tMax: 6, mode: 'once' };
      return tab;
    },
  },
  {
    id: 'three-times-the-teeth',
    mode: 'forces',
    title: 'Three times the teeth',
    blurb: 'A third of the speed and three times the turning force. Put one in between, and only the direction changes.',
    build: () => {
      const tab = makeTab('forces', 'Gears');
      tab.forces = { ...tab.forces, view: 'gears', dials: [{ id: 'gears.first', min: 8, max: 40 }, { id: 'gears.second', min: 8, max: 40 }, { id: 'gears.between', min: 0, max: 30 }] };
      tab.timeline = { ...tab.timeline, tMax: 60, playing: true };
      return tab;
    },
  },
  {
    id: 'how-hollow-is-a-ship',
    mode: 'forces',
    title: 'How hollow is a ship?',
    blurb: 'Solid steel goes straight down. Hollow it out until the water it pushes aside weighs as much as it does.',
    build: () => {
      const tab = makeTab('forces', 'Steel');
      tab.forces = {
        ...tab.forces,
        view: 'float',
        values: { ...tab.forces.values, 'float.from': 30, 'float.hollow': 80 },
        choices: { ...tab.forces.choices, 'float.solid': 'steel' },
        dials: [{ id: 'float.hollow', min: 0, max: 95 }, { id: 'float.liquid', min: null, max: null }],
      };
      tab.timeline = { ...tab.timeline, tMax: 12, mode: 'once', playing: true };
      return tab;
    },
  },
  {
    id: 'falling-round-the-earth',
    mode: 'forces',
    title: 'Falling round the Earth',
    blurb: 'At 100% it goes round for ever. A little less and it dips in; a lot less and it lands; past 141% it never comes back.',
    build: () => {
      const tab = makeTab('forces', 'Orbit');
      tab.forces = { ...tab.forces, view: 'orbit', values: { ...tab.forces.values, 'orbit.earthAt': 26.6 }, dials: [{ id: 'orbit.speed', min: 0, max: 150 }] };
      tab.timeline = { ...tab.timeline, tMax: 40, playing: true };
      return tab;
    },
  },

  // ------------------------------------------------------------------ ripples

  {
    id: 'ripples-through-a-gap',
    mode: 'ripples',
    title: 'Ripples through a gap',
    blurb: 'Straight waves come out round. Widen the gap and they hardly notice it.',
    build: () => {
      const tab = makeTab('ripples', 'Gap');
      tab.ripples = { ...tab.ripples, choices: { ...tab.ripples.choices, 'tank.obstacle': 'gap' }, dials: [{ id: 'tank.gap', min: 0.5, max: 12 }, { id: 'tank.frequency', min: 4, max: 20 }] };
      tab.timeline = { ...tab.timeline, tMax: 6, speed: 0.2, playing: true };
      return tab;
    },
  },
  {
    id: 'ripples-from-two-points',
    mode: 'ripples',
    title: 'Two dippers in step',
    blurb: 'Where crest meets crest the water leaps, and between them are lines where it is always flat.',
    build: () => {
      const tab = makeTab('ripples', 'Two points');
      tab.ripples = { ...tab.ripples, values: { ...tab.ripples.values, 'tank.frequency': 10 }, choices: { ...tab.ripples.choices, 'tank.dipper': 'two' }, dials: [{ id: 'tank.frequency', min: 4, max: 20 }] };
      tab.timeline = { ...tab.timeline, tMax: 6, speed: 0.2, playing: true };
      return tab;
    },
  },
  {
    id: 'the-air-in-a-sound',
    mode: 'ripples',
    title: 'The air in a sound',
    blurb: 'Follow the red one. The sound goes past it and away, and it is still where it was.',
    build: () => {
      const tab = makeTab('ripples', 'Sound');
      tab.ripples = { ...tab.ripples, view: 'shaking', dials: [{ id: 'shaking.kind', min: null, max: null }, { id: 'shaking.size', min: 0, max: 1.4 }] };
      tab.timeline = { ...tab.timeline, tMax: 20, playing: true };
      return tab;
    },
  },

  // ------------------------------------------------------------------ nuclear

  {
    id: 'gold-foil',
    mode: 'nuclear',
    title: 'The gold foil experiment',
    blurb: 'Two thousand alphas a second. Nearly all go straight on; wait long enough and one comes back. Then try it on a plum pudding.',
    build: () => {
      const tab = makeTab('nuclear', 'Gold foil');
      tab.nuclear = { ...tab.nuclear, view: 'foil', dials: [{ id: 'foil.model', min: null, max: null }, { id: 'foil.thickness', min: 0.1, max: 2 }] };
      tab.timeline = { ...tab.timeline, tMax: 60, mode: 'once', playing: true };
      return tab;
    },
  },
  {
    id: 'which-one-next',
    mode: 'nuclear',
    title: 'Which one goes next?',
    blurb: 'Nobody can say. But half of them go every five seconds, near enough.',
    build: () => {
      const tab = makeTab('nuclear', 'Decay');
      tab.nuclear = { ...tab.nuclear, view: 'decay', dials: [{ id: 'decay.count', min: 10, max: 900 }, { id: 'decay.halfLife', min: 2, max: 12 }, { id: 'decay.sample', min: null, max: null }] };
      tab.timeline = { ...tab.timeline, tMax: 30, mode: 'once', playing: true };
      return tab;
    },
  },
  {
    id: 'paper-aluminium-lead',
    mode: 'nuclear',
    title: 'Paper, aluminium, lead',
    blurb: 'One sheet stops the alphas dead. Change the source, and then find something that stops that.',
    build: () => {
      const tab = makeTab('nuclear', 'Absorbers');
      tab.nuclear = {
        ...tab.nuclear,
        view: 'bench',
        values: { ...tab.nuclear.values, 'bench.thickness': 0.1 },
        choices: { ...tab.nuclear.choices, 'bench.absorber': 'paper' },
        dials: [{ id: 'bench.source', min: null, max: null }, { id: 'bench.absorber', min: null, max: null }, { id: 'bench.thickness', min: 0.1, max: 50 }, { id: 'bench.distance', min: 1, max: 50 }],
      };
      tab.timeline = { ...tab.timeline, tMax: 60, mode: 'once', playing: true };
      return tab;
    },
  },
  {
    id: 'hold-the-reactor-steady',
    mode: 'nuclear',
    title: 'Hold the reactor steady',
    blurb: 'Pull the control rods out and it grows; push them in and it dies. There is a place in between, and it does not stay put.',
    build: () => {
      const tab = makeTab('nuclear', 'Reactor');
      tab.nuclear = { ...tab.nuclear, view: 'chain', choices: { ...tab.nuclear.choices, 'chain.pile': 'reactor' }, dials: [{ id: 'chain.rods', min: 0, max: 100 }] };
      tab.timeline = { ...tab.timeline, tMax: 40, mode: 'once', playing: true };
      return tab;
    },
  },
  {
    id: 'hydrogens-red-line',
    mode: 'nuclear',
    title: 'Hydrogen’s red line',
    blurb: 'Fall from level 3 to level 2 and out comes 656 nm, every time. Try from 4, and it is blue-green.',
    build: () => {
      const tab = makeTab('nuclear', 'Levels');
      tab.nuclear = { ...tab.nuclear, view: 'levels', dials: [{ id: 'levels.lower', min: null, max: null }, { id: 'levels.upper', min: null, max: null }] };
      tab.timeline = { ...tab.timeline, tMax: 60, playing: true };
      return tab;
    },
  },

  // -------------------------------------------------------------------- heat

  {
    id: 'solid-liquid-gas',
    mode: 'heat',
    title: 'Solid, liquid and gas',
    blurb: 'The same particles in the same box, cold, warm and hot. All they are told is that they attract one another.',
    build: () => {
      const tab = makeTab('heat', 'Three states');
      tab.timeline = { ...tab.timeline, tMax: 20, playing: true };
      return tab;
    },
  },
  {
    id: 'melt-them-and-freeze-them',
    mode: 'heat',
    title: 'Melt them, then freeze them again',
    blurb: 'Watch the two bars stay level: all the heat is in there, moving the particles or pulling them apart. Then turn the heater to a cooler.',
    build: () => {
      const tab = makeTab('heat', 'Particles');
      tab.heat = { ...tab.heat, view: 'box', dials: [{ id: 'box.heater', min: -5, max: 5 }] };
      tab.timeline = { ...tab.timeline, tMax: 60, mode: 'once', playing: true };
      return tab;
    },
  },
  {
    id: 'ice-to-steam',
    mode: 'heat',
    title: 'From ice to steam',
    blurb: 'A hundred grams of ice at 500 W. Two long waits, and the second is nearly seven times the first.',
    build: () => {
      const tab = makeTab('heat', 'Water');
      tab.heat = {
        ...tab.heat,
        view: 'heater',
        values: { ...tab.heat.values, 'heater.mass': 0.1, 'heater.power': 500, 'heater.start': -20 },
        choices: { ...tab.heat.choices, 'heater.substance': 'water', 'heater.show': 'both' },
      };
      tab.timeline = { ...tab.timeline, tMax: 640, speed: 25, mode: 'once', playing: true };
      return tab;
    },
  },
  {
    id: 'brick-against-foam',
    mode: 'heat',
    title: 'Ten centimetres of brick, or of foam',
    blurb: 'Two rooms on a freezing night with the heating off. Each dot is the same amount of energy, and each second is an hour.',
    build: () => {
      const tab = makeTab('heat', 'Walls');
      tab.heat = {
        ...tab.heat,
        view: 'wall',
        values: { ...tab.heat.values, 'wall.thicknessB': 10 },
        choices: { ...tab.heat.choices, 'wall.materialB': 'foam' },
        dials: [{ id: 'wall.materialA', min: null, max: null }, { id: 'wall.thicknessA', min: 2, max: 60 }],
      };
      tab.timeline = { ...tab.timeline, tMax: 24, mode: 'once', playing: true };
      return tab;
    },
  },
  {
    id: 'why-the-earth-is-not-frozen',
    mode: 'heat',
    title: 'Why the Earth is not frozen',
    blurb: 'Take away the infrared that the air absorbs and it settles at 18 °C below zero. Each second is a year.',
    build: () => {
      const tab = makeTab('heat', 'The Earth');
      tab.heat = {
        ...tab.heat,
        view: 'earth',
        values: { ...tab.heat.values, 'earth.air': 0 },
        dials: [{ id: 'earth.air', min: 0, max: 100 }, { id: 'earth.reflects', min: 0, max: 80 }],
      };
      tab.timeline = { ...tab.timeline, tMax: 30, mode: 'once', playing: true };
      return tab;
    },
  },

  {
    id: 'rc-charging',
    mode: 'circuits',
    title: 'RC charging curve',
    blurb: 'The exponential every course starts with, drawn beside the formula that predicts it.',
    build: () => {
      const tab = makeTab('circuits', 'RC');
      tab.circuits = {
        ...tab.circuits,
        world: {
          ...tab.circuits.world,
          elements: [
            part('cell', 'cell', 0, 0, 'h', 'Cell', { emf: 9, internal: 0.1 }, true),
            part('r', 'resistor', 2, 0, 'h', 'R', { resistance: 4700 }),
            part('c', 'capacitor', 3, 0, 'h', 'C', { capacitance: 100e-6, initial: 0 }),
            part('sw', 'switch', 1, 0, 'h', 'Switch', { closed: 1 }),
            part('gnd', 'ground', 2, -1, 'v', ''),
            ...rail(4, -1),
          ],
        },
        readings: [reading('a', 'voltage', 'c', 0), reading('b', 'current', 'r', 1)],
        analysis: 'transient',
      };
      tab.viewport = { xMin: -0.9, xMax: 4.9, yMin: -2.4, yMax: 1.4 };
      tab.timeline = { ...tab.timeline, tMax: 3, playing: true };
      return tab;
    },
  },
  {
    id: 'rlc-ringing',
    mode: 'circuits',
    title: 'RLC ringing',
    blurb: 'An underdamped loop. Raise R past the critical value and the oscillation dies.',
    build: () => {
      const tab = makeTab('circuits', 'RLC');
      tab.circuits = {
        ...tab.circuits,
        world: {
          ...tab.circuits.world,
          elements: [
            part('cell', 'cell', 0, 0, 'h', 'Cell', { emf: 5, internal: 0.1 }, true),
            part('r', 'resistor', 1, 0, 'h', 'R', { resistance: 30 }),
            part('l', 'inductor', 2, 0, 'h', 'L', { inductance: 0.05, initial: 0 }),
            part('c', 'capacitor', 3, 0, 'h', 'C', { capacitance: 2e-6, initial: 0 }),
            part('gnd', 'ground', 2, -1, 'v', ''),
            ...rail(4, -1),
          ],
        },
        readings: [reading('a', 'voltage', 'c', 0), reading('b', 'current', 'l', 1)],
        dials: [{ id: 'r.resistance', min: 10, max: 1000 }],
        analysis: 'transient',
      };
      tab.viewport = { xMin: -0.9, xMax: 4.9, yMin: -2.4, yMax: 1.4 };
      // Ten milliseconds of ringing. At 1× that replays a hundred times a
      // second, which reads as a broken animation rather than as an
      // oscillation; five hundred times slow puts it at five seconds.
      tab.timeline = { ...tab.timeline, tMax: 0.01, speed: playbackSpeed(0.01), playing: true };
      return tab;
    },
  },
  {
    id: 'led-resistor',
    mode: 'circuits',
    title: 'LED and series resistor',
    blurb: 'The exponential diode model, solved properly. Shrink the resistor and watch it brighten.',
    build: () => {
      const tab = makeTab('circuits', 'LED');
      tab.circuits = {
        ...tab.circuits,
        world: {
          ...tab.circuits.world,
          elements: [
            part('cell', 'cell', 0, 0, 'h', 'Cell', { emf: 5, internal: 0.05 }, true),
            part('r', 'resistor', 1, 0, 'h', 'R', { resistance: 220 }),
            part('led', 'led', 3, 0, 'h', 'LED', { forward: 2, ideality: 2, rating: 0.02 }),
            part('meter', 'ammeter', 2, 0, 'h', 'Ammeter'),
            part('gnd', 'ground', 2, -1, 'v', ''),
            ...rail(4, -1),
          ],
        },
        readings: [reading('a', 'current', 'led', 0), reading('b', 'voltage', 'led', 1)],
        dials: [{ id: 'r.resistance', min: 100, max: 10000 }],
        analysis: 'dc',
      };
      tab.viewport = { xMin: -0.9, xMax: 4.9, yMin: -2.4, yMax: 1.4 };
      return tab;
    },
  },
  {
    id: 'potential-divider',
    mode: 'circuits',
    title: 'Potential divider with a thermistor',
    blurb: 'Drag the temperature and watch the output voltage swing — the basis of every simple sensor circuit.',
    build: () => {
      const tab = makeTab('circuits', 'Divider');
      tab.circuits = {
        ...tab.circuits,
        world: {
          ...tab.circuits.world,
          temperature: 25,
          elements: [
            part('cell', 'cell', 0, 0, 'h', 'Supply', { emf: 5, internal: 0.05 }, true),
            part('th', 'thermistor', 1, 0, 'h', 'Thermistor', { r25: 10000, beta: 3950 }),
            part('r', 'resistor', 2, 0, 'h', 'R', { resistance: 10000 }),
            part('vm', 'voltmeter', 2, 1, 'h', 'Voltmeter', { resistance: 1e7 }),
            part('gnd', 'ground', 2, -1, 'v', ''),
            ...rail(3, -1),
            part('w7', 'wire', 2, 0, 'v', ''),
            part('w8', 'wire', 3, 0, 'v', ''),
          ],
        },
        readings: [reading('a', 'voltage', 'vm', 0), reading('b', 'resistance', 'th', 1)],
        dials: [{ id: 'temperature', min: -20, max: 100 }],
        analysis: 'dc',
      };
      tab.viewport = { xMin: -0.9, xMax: 4.4, yMin: -2.4, yMax: 2 };
      return tab;
    },
  },
  {
    id: 'lamp-is-not-a-resistor',
    mode: 'circuits',
    title: 'A lamp is not a resistor',
    blurb: 'The supply turns itself up, down and through zero while the graph draws current against voltage. The filament heats up, so the line bends.',
    build: () => {
      const tab = makeTab('circuits', 'Lamp I–V');
      tab.circuits = {
        ...tab.circuits,
        world: {
          ...tab.circuits.world,
          elements: [
            part('supply', 'supply', 0, 0, 'h', 'Supply', { voltage: 6, sweep: 400 }, true),
            part('am', 'ammeter', 1, 0, 'h', 'A'),
            part('lamp', 'bulb', 2, 0, 'h', 'Lamp', { resistance: 12, rating: 3, filament: 1 }),
            part('gnd', 'ground', 2, -1, 'v', ''),
            ...rail(3, -1),
          ],
        },
        readings: [reading('a', 'voltage', 'lamp', 0), reading('b', 'current', 'lamp', 1), reading('c', 'filament', 'lamp', 2)],
        plotMode: 'phase',
        phaseX: 'a',
        phaseY: 'b',
        analysis: 'transient',
      };
      tab.viewport = { xMin: -0.9, xMax: 3.9, yMin: -2.4, yMax: 1.4 };
      // Slow enough for the filament to keep up with the dial, and quick enough
      // to sit through.
      tab.timeline = { ...tab.timeline, tMax: 400, speed: 40, playing: true };
      return tab;
    },
  },
  {
    id: 'length-of-a-wire',
    mode: 'circuits',
    title: 'Resistance and the length of a wire',
    blurb: 'Slide the clip, press Take a reading, and slide it again. The graph is made of nothing but the readings you took.',
    build: () => {
      const tab = makeTab('circuits', 'Test wire');
      tab.circuits = {
        ...tab.circuits,
        world: {
          ...tab.circuits.world,
          elements: [
            part('supply', 'supply', 0, 0, 'h', 'Supply', { voltage: 1.5 }, true),
            part('am', 'ammeter', 1, 0, 'h', 'A'),
            part('wire', 'testwire', 2, 0, 'h', 'Wire', { length: 20, diameter: 0.3, resistivity: 49 }),
            part('vm', 'voltmeter', 2, 1, 'h', 'V', { resistance: 1e7 }),
            part('gnd', 'ground', 2, -1, 'v', ''),
            ...rail(3, -1),
            part('w7', 'wire', 2, 0, 'v', ''),
            part('w8', 'wire', 3, 0, 'v', ''),
          ],
        },
        readings: [
          reading('a', 'length', 'wire', 0),
          reading('b', 'voltage', 'vm', 1),
          reading('c', 'current', 'am', 2),
          reading('d', 'resistance', 'wire', 3),
        ],
        dials: [{ id: 'wire.length', min: 10, max: 100 }],
        phaseX: 'a',
        phaseY: 'd',
        analysis: 'dc',
      };
      tab.viewport = { xMin: -0.9, xMax: 3.9, yMin: -2.4, yMax: 2 };
      return tab;
    },
  },
  {
    id: 'night-light',
    mode: 'circuits',
    title: 'A night light',
    blurb: 'In daylight the LDR steals the current from the LED beside it. Turn the light level down and the LED comes on.',
    build: () => {
      const tab = makeTab('circuits', 'Night light');
      tab.circuits = {
        ...tab.circuits,
        world: {
          ...tab.circuits.world,
          light: 500,
          elements: [
            part('battery', 'battery', 0, 0, 'h', 'Battery', { emf: 1.5, cells: 4, internal: 0.3 }, true),
            part('r', 'resistor', 1, 0, 'h', 'R', { resistance: 1000 }),
            part('ldr', 'ldr', 2, 0, 'h', 'LDR', { r10: 5000, gamma: 0.7 }),
            part('led', 'led', 2, 1, 'h', 'LED', { forward: 2, ideality: 2, rating: 0.005 }),
            part('gnd', 'ground', 2, -1, 'v', ''),
            ...rail(3, -1),
            part('w7', 'wire', 2, 0, 'v', ''),
            part('w8', 'wire', 3, 0, 'v', ''),
          ],
        },
        readings: [reading('a', 'light', 'ldr', 0), reading('b', 'resistance', 'ldr', 1), reading('c', 'voltage', 'led', 2), reading('d', 'current', 'led', 3)],
        dials: [{ id: 'light', min: 1, max: 1000 }],
        phaseX: 'a',
        phaseY: 'd',
        analysis: 'dc',
      };
      tab.viewport = { xMin: -0.9, xMax: 3.9, yMin: -2.4, yMax: 2 };
      return tab;
    },
  },
  {
    id: 'double-well',
    mode: 'quantum',
    title: 'A double well, and the states that straddle it',
    blurb:
      'Two wells side by side. Each level of a single well splits into a symmetric and an antisymmetric pair — the whole of chemical bonding, in one picture.',
    build: () => {
      const tab = makeTab('quantum', 'Double well');
      tab.quantum = {
        ...tab.quantum,
        world: {
          ...tab.quantum.world,
          view: 'bound',
          xMin: -4,
          xMax: 4,
          points: 700,
          levels: 6,
          features: [
            { id: 'l', kind: 'well', centre: -0.7, width: 0.8, height: 6 },
            { id: 'r', kind: 'well', centre: 0.7, width: 0.8, height: 6 },
          ],
        },
        selectedId: 'l',
        level: 0,
      };
      tab.viewport = { xMin: -4, xMax: 4, yMin: -7, yMax: 3 };
      return tab;
    },
  },
  {
    id: 'tunnelling',
    mode: 'quantum',
    title: 'Tunnelling through a barrier',
    blurb:
      'A wavepacket with less energy than the barrier in front of it. Most of it comes back; some of it does not. Press play.',
    build: () => {
      const tab = makeTab('quantum', 'Tunnelling');
      tab.quantum = {
        ...tab.quantum,
        world: {
          ...tab.quantum.world,
          view: 'evolve',
          xMin: -12,
          xMax: 12,
          points: 900,
          features: [{ id: 'b', kind: 'barrier', centre: 0, width: 0.35, height: 5 }],
          packet: { centre: -5, width: 1, momentum: 10 },
          duration: 16,
          absorbing: true,
        },
        selectedId: 'b',
      };
      tab.timeline = { ...tab.timeline, tMax: 16, playing: true };
      return tab;
    },
  },
  {
    id: 'quantum-harmonic',
    mode: 'quantum',
    title: 'The harmonic oscillator ladder',
    blurb:
      'Evenly spaced levels, each half a quantum above the last, and a ground state that cannot sit still.',
    build: () => {
      const tab = makeTab('quantum', 'Oscillator');
      tab.quantum = {
        ...tab.quantum,
        world: {
          ...tab.quantum.world,
          view: 'bound',
          xMin: -6,
          xMax: 6,
          points: 700,
          levels: 8,
          features: [{ id: 'h', kind: 'harmonic', centre: 0, width: 4, height: 6 }],
        },
        selectedId: 'h',
        stacked: true,
      };
      tab.viewport = { xMin: -6, xMax: 6, yMin: -0.5, yMax: 8 };
      return tab;
    },
  },
  {
    id: 'periodic-trends',
    mode: 'chemistry',
    title: 'Why the table is shaped the way it is',
    blurb:
      'The periodic table shaded by atomic radius, with the trend plotted underneath. Every jump is a new shell.',
    build: () => {
      const tab = makeTab('chemistry', 'Trends');
      tab.chemistry = {
        ...tab.chemistry,
        selected: 11,
        colourBy: 'radius',
        plotProperty: 'radius',
        showTrend: true,
      };
      return tab;
    },
  },
  {
    id: 'copper-exception',
    mode: 'chemistry',
    title: 'Where the filling rule breaks',
    blurb:
      'Copper should be 3d⁹ 4s². It is 3d¹⁰ 4s¹, because a full d subshell is worth more than a full s. Twenty elements cheat like this.',
    build: () => {
      const tab = makeTab('chemistry', 'Copper');
      tab.chemistry = {
        ...tab.chemistry,
        selected: 29,
        colourBy: 'category',
        atomView: 'shells',
        animate: true,
        showTrend: false,
      };
      return tab;
    },
  },
  {
    id: 'd-orbital',
    mode: 'chemistry',
    title: 'The shape of a d orbital',
    blurb:
      'Iron’s outermost electrons are filling 3d. This is |ψ|² for a hydrogen-like 3d orbital — no radial nodes and two angular ones, computed from the Laguerre and Legendre functions rather than drawn.',
    build: () => {
      const tab = makeTab('chemistry', 'Orbital');
      tab.chemistry = {
        ...tab.chemistry,
        selected: 26,
        colourBy: 'category',
        atomView: 'orbital',
        animate: false,
        showTrend: false,
      };
      return tab;
    },
  },

  // ------------------------------------------------------------------- waves

  {
    id: 'wave-junction',
    mode: 'waves',
    title: 'A pulse meeting a heavier string',
    blurb:
      'Half the string is twice as dense. Part of the pulse goes on, part comes back upside down, and the amplitudes are (c₂−c₁)/(c₂+c₁) exactly.',
    build: () => {
      const tab = makeTab('waves', 'Junction');
      tab.waves = {
        ...tab.waves,
        world: {
          ...tab.waves.world,
          view: 'propagate',
          medium: 'string',
          params: { tension: 40, density: 0.01 },
          length: 1,
          points: 900,
          // Absorbing ends so the only echo on screen is the one from the
          // junction, which is the thing being demonstrated.
          left: 'absorbing',
          right: 'absorbing',
          junction: 0.5,
          // Speed halves, so r = (0.5 − 1)/(0.5 + 1) = −1/3: a third of the
          // amplitude comes back, inverted.
          speedRatio: 0.5,
          source: { kind: 'pulse', centre: 0.18, width: 0.025, frequency: 200, amplitude: 1 },
          // v = √(T/µ) = 63 m/s, so the pulse reaches the junction at 5 ms.
          // Ten milliseconds leaves both halves of it still on screen at the
          // end of the run rather than swallowed by the absorbing ends.
          duration: 0.01,
        },
        selectedId: null,
      };
      // The pulse crosses in milliseconds; slow motion is the only way to
      // watch it meet the junction and split.
      tab.timeline = { ...tab.timeline, playing: true, tMax: 0.01, speed: playbackSpeed(0.01) };
      return tab;
    },
  },
  {
    id: 'single-slit',
    mode: 'waves',
    title: 'One slit is enough',
    blurb:
      'A single 80 µm slit in green light. The first dark fringe sits at θ = λ/a — 6.9 mrad, or 13.8 mm on a screen two metres away — and it comes from summing over the aperture, not from a formula.',
    build: () => {
      const tab = makeTab('waves', 'Single slit');
      tab.waves = {
        ...tab.waves,
        world: {
          ...tab.waves.world,
          view: 'diffract',
          wavelength: 550,
          slits: [{ id: 'slit', centre: 0, width: 0.08, transmission: 1, phase: 0 }],
          screenDistance: 2,
          // λ/a = 6.875 mrad, so the first zero lands 13.75 mm out and four
          // orders fit inside ±30 mm.
          screenWidth: 0.03,
          sourceDistance: 0,
        },
        selectedId: 'slit',
        showAnalytic: true,
        logIntensity: false,
      };
      return tab;
    },
  },
  {
    id: 'grating',
    mode: 'waves',
    title: 'Six slits, and why a grating is sharp',
    blurb:
      'The same integral over six apertures. The orders narrow as 1/N and four faint secondary maxima appear between each pair — on a log scale you can count them.',
    build: () => {
      const tab = makeTab('waves', 'Grating');
      const pitch = 0.08;
      tab.waves = {
        ...tab.waves,
        world: {
          ...tab.waves.world,
          view: 'diffract',
          wavelength: 550,
          slits: Array.from({ length: 6 }, (_, i) => ({
            id: `g${i}`,
            centre: (i - 2.5) * pitch,
            width: 0.02,
            transmission: 1,
            phase: 0,
          })),
          screenDistance: 2,
          screenWidth: 0.035,
          sourceDistance: 0,
        },
        selectedId: 'g0',
        // The two-slit formula is not the right analytic curve for six, and
        // saying so on screen is more honest than drawing it anyway.
        showAnalytic: false,
        logIntensity: true,
      };
      return tab;
    },
  },
  {
    id: 'prism-tir',
    mode: 'waves',
    title: 'A prism that cannot let light out',
    blurb:
      'Light enters a glass block square-on and meets a 45° exit face — past the 41.8° critical angle, so all of it turns through a right angle. This is the prism in a pair of binoculars.',
    build: () => {
      const tab = makeTab('waves', 'Prism');
      tab.waves = {
        ...tab.waves,
        world: {
          ...tab.waves.world,
          view: 'rays',
          surfaces: [
            { id: 'entry', z: 0, radius: 0, tilt: 0, aperture: 26, index: 1.5, abbe: 0, mirror: false, label: 'Entry face' },
            { id: 'exit', z: 34, radius: 0, tilt: 45, aperture: 26, index: 1, abbe: 0, mirror: false, label: '45° face' },
          ],
          rayCount: 9,
          rayHeight: 16,
          objectDistance: 0,
          rayAngle: 0,
        },
        selectedId: 'exit',
        showEquations: true,
      };
      return tab;
    },
  },
  {
    id: 'dispersion',
    mode: 'waves',
    title: 'White light through a prism',
    blurb:
      'A 20° wedge of dense flint. Blue refracts more than red because n depends on wavelength — set the Abbe number to zero and the spectrum collapses to a single white ray.',
    build: () => {
      const tab = makeTab('waves', 'Prism');
      tab.waves = {
        ...tab.waves,
        world: {
          ...tab.waves.world,
          view: 'rays',
          surfaces: [
            // SF11: n_d = 1.7847, V_d = 25.7. Steepen the wedge much past this
            // and the flint stops transmitting altogether — a high index buys
            // dispersion at the cost of a low critical angle.
            { id: 'in', z: 0, radius: 0, tilt: -20, aperture: 34, index: 1.7847, abbe: 25.7, mirror: false, label: 'Entry face' },
            { id: 'out', z: 34, radius: 0, tilt: 20, aperture: 34, index: 1, abbe: 0, mirror: false, label: 'Exit face' },
          ],
          rayCount: 1,
          rayHeight: 0,
          objectDistance: 0,
          rayAngle: 0,
          dispersion: true,
          spectrumLines: 15,
        },
        selectedId: 'in',
        showEquations: true,
      };
      // A 40° apex deviates the beam by about 35°, so the frame follows it up
      // and to the right rather than sitting square on the axis.
      tab.viewport = { xMin: -20, xMax: 100, yMin: -10, yMax: 55 };
      return tab;
    },
  },
  {
    id: 'real-image',
    mode: 'waves',
    title: 'Where the lens equation stops being true',
    blurb:
      'f = 60 mm, object at 120 mm, so 1/v = 1/f − 1/u puts the image at 120. The traced rays cross anywhere from 113 to 130 mm, and that spread is spherical aberration.',
    build: () => {
      const tab = makeTab('waves', 'Lens');
      tab.waves = {
        ...tab.waves,
        world: {
          ...tab.waves.world,
          view: 'rays',
          surfaces: [
            { id: 'front', z: 0, radius: 60, tilt: 0, aperture: 20, index: 1.5, abbe: 0, mirror: false, label: 'Front' },
            { id: 'back', z: 10, radius: -60, tilt: 0, aperture: 20, index: 1, abbe: 0, mirror: false, label: 'Back' },
          ],
          rayCount: 13,
          // A fan wide enough that the marginal rays miss the paraxial focus
          // by seventeen millimetres. Narrow it and the lens equation comes
          // back true, which is the other half of the lesson.
          rayHeight: 15,
          objectDistance: 120,
          rayAngle: 0,
        },
        selectedId: 'front',
        showEquations: true,
      };
      return tab;
    },
  },

  // ----------------------------------------------------------------- signals

  {
    id: 'crossing-chirps',
    mode: 'signals',
    title: 'Two chirps crossing',
    blurb:
      'One tone sweeping up, one sweeping down, and a spectrogram that shows both. Neither is visible in the waveform.',
    build: () => {
      const tab = makeTab('signals', 'Chirps');
      tab.signals = {
        ...tab.signals,
        view: 'spectrogram',
        // Instantaneous frequency is the derivative of the phase: 120 + 800t
        // rising, 1000 − 800t falling. They meet at t = 0.55 s, 560 Hz.
        expression: 'sin(2*pi*(120*t + 400*t^2)) + sin(2*pi*(1000*t - 400*t^2))',
        sampleRate: 2400,
        duration: 1,
        window: 'hann',
        windowSize: 256,
        noise: 0,
      };
      return tab;
    },
  },
  {
    id: 'buried-tone',
    mode: 'signals',
    title: 'A tone buried in noise',
    blurb:
      'A 77 Hz sine at a seventh the amplitude of the noise on top of it. The waveform is hopeless; in the spectrum it stands 20 dB clear.',
    build: () => {
      const tab = makeTab('signals', 'Buried tone');
      tab.signals = {
        ...tab.signals,
        view: 'spectrum',
        expression: '0.15*sin(2*pi*77*t)',
        sampleRate: 2000,
        // Sixteen thousand samples: the tone lands in one bin and the noise
        // spreads over eight thousand, and that ratio is the processing gain.
        // Halve the recording and the peak drops into the grass.
        duration: 8,
        noise: 1,
        seed: 'buried',
        window: 'hann',
        decibels: true,
      };
      return tab;
    },
  },
  {
    id: 'rc-response',
    mode: 'signals',
    title: 'An RC filter, measured',
    blurb:
      'A first-order low pass is exactly a 1 kΩ resistor and a 100 nF capacitor: corner at 1592 Hz, −20 dB per decade, −45° of phase. Build it in the circuits mode and compare.',
    build: () => {
      const tab = makeTab('signals', 'RC response');
      tab.signals = {
        ...tab.signals,
        view: 'filter',
        // 50 kHz of Nyquist, so a decade and a half of the roll-off fits on
        // the Bode plot before the bilinear transform's zero at Nyquist bends
        // the curve down and the slope stops being −20 dB per decade.
        sampleRate: 100000,
        duration: 0.02,
        expression: 'sign(sin(2*pi*300*t))',
        filter: {
          ...tab.signals.filter,
          family: 'butterworth',
          response: 'lowpass',
          // One pole, one zero at Nyquist: the bilinear transform of 1/(1+sRC).
          order: 1,
          cutoff: 1 / (2 * Math.PI * 1e3 * 100e-9),
          sampleRate: 100000,
        },
        filtered: true,
        logFrequency: true,
        decibels: true,
      };
      return tab;
    },
  },
  {
    id: 'chebyshev-band',
    mode: 'signals',
    title: 'Ripple, and what it buys you',
    blurb:
      'An eighth-order Chebyshev band pass. Give up a decibel of flatness and the skirts fall away twice as fast: 42 dB down at 1.5 kHz, where a Butterworth of the same order manages 19.',
    build: () => {
      const tab = makeTab('signals', 'Chebyshev');
      tab.signals = {
        ...tab.signals,
        view: 'filter',
        sampleRate: 8000,
        filter: {
          ...tab.signals.filter,
          family: 'chebyshev',
          response: 'bandpass',
          order: 8,
          cutoff: 300,
          cutoffHigh: 1200,
          ripple: 1,
          sampleRate: 8000,
        },
        logFrequency: true,
        decibels: true,
      };
      return tab;
    },
  },
  {
    id: 'aliasing',
    mode: 'signals',
    title: 'Undersampling on purpose',
    blurb:
      'A 900 Hz tone sampled at 1 kHz comes back as 100 Hz, and the reconstruction is a perfectly good sine of the wrong frequency. The wagon wheel, in one plot.',
    build: () => {
      const tab = makeTab('signals', 'Aliasing');
      tab.signals = {
        ...tab.signals,
        view: 'sampling',
        // |900 − 1000| = 100 Hz. Nothing downstream can tell the two apart:
        // the samples are identical.
        toneFrequency: 900,
        sampleFrequency: 1000,
      };
      return tab;
    },
  },

  // ------------------------------------------------------------- optimisation

  {
    id: 'transport-plan',
    mode: 'optimisation',
    title: 'A blending problem',
    blurb:
      'Minimise the cost of a feed mix that has to clear two nutrient minimums. The region is unbounded upwards and the answer is still a corner.',
    build: () => {
      const tab = makeTab('optimisation', 'Feed mix');
      tab.optimisation = {
        ...tab.optimisation,
        view: 'linear',
        /* Greater-than constraints, which is where two-phase simplex earns its
         * keep: the origin is infeasible, so there is no free starting corner
         * and phase one has to find one. Minimise 3x + 5y subject to
         * 2x + y ≥ 8 and x + 3y ≥ 9. The optimum is at (3, 2) with cost 19. */
        program: {
          objective: [3, 5],
          maximise: false,
          nonNegative: true,
          constraints: [
            { id: uid('con'), coefficients: [2, 1], relation: '>=', rhs: 8, label: 'Protein' },
            { id: uid('con'), coefficients: [1, 3], relation: '>=', rhs: 9, label: 'Fibre' },
          ],
        },
        simplexStep: -1,
        showRegion: true,
        showObjectiveLine: true,
      };
      tab.viewport = { xMin: -0.5, xMax: 10, yMin: -0.5, yMax: 9 };
      return tab;
    },
  },
  {
    id: 'descent-methods',
    mode: 'optimisation',
    title: 'Momentum on a banana',
    blurb:
      "Rosenbrock's valley is curved, so the gradient almost never points along it. Switch the method to plain gradient descent and watch the same run stall.",
    build: () => {
      const tab = makeTab('optimisation', 'Rosenbrock');
      tab.optimisation = {
        ...tab.optimisation,
        view: 'descent',
        surface: '(1 - x)^2 + 100*(y - x^2)^2',
        method: 'momentum',
        rate: 0.001,
        momentum: 0.92,
        descentSteps: 3000,
        startX: -1.5,
        startY: 2.2,
        showContours: true,
        contourCount: 18,
      };
      tab.viewport = { xMin: -2, xMax: 2, yMin: -0.6, yMax: 3 };
      return tab;
    },
  },
  {
    id: 'lagrange-box',
    mode: 'optimisation',
    title: 'The largest rectangle in an ellipse',
    blurb:
      'Maximise xy on x²/4 + y² = 1. The multiplier condition is drawn as two arrows lying on the same line, which is the entire method.',
    build: () => {
      const tab = makeTab('optimisation', 'Lagrange');
      tab.optimisation = {
        ...tab.optimisation,
        view: 'lagrange',
        /* The quarter-rectangle of largest area inside the ellipse sits at
         * x = √2, y = 1/√2, where xy = 1. Worth having as an example because
         * the constraint is not a circle: ∇g is no longer radial, so the two
         * arrows agreeing is visibly a statement about directions rather than
         * a coincidence of symmetry. */
        objective: 'x*y',
        constraint: 'x^2/4 + y^2 - 1',
        showGradients: true,
        showContours: true,
        contourCount: 16,
      };
      tab.viewport = { xMin: -2.6, xMax: 2.6, yMin: -1.6, yMax: 1.6 };
      return tab;
    },
  },

  // ------------------------------------------------------------ number theory

  {
    id: 'carmichael-fools-fermat',
    mode: 'number-theory',
    title: 'The composite Fermat’s test cannot see',
    blurb:
      '561 = 3·11·17 passes Fermat’s test for every base coprime to it, so no number of rounds exposes it. Miller–Rabin takes one, and the panel counts how many bases each is fooled by.',
    build: () => {
      const tab = makeTab('number-theory', 'Carmichael');
      tab.numberTheory = { ...tab.numberTheory, view: 'primes', primeView: 'test', candidate: 561, witnessBase: 2 };
      return tab;
    },
  },
  {
    id: 'rsa-you-can-follow',
    mode: 'number-theory',
    title: 'RSA on numbers you can check by hand',
    blurb:
      'p = 61, q = 53, e = 17. Every intermediate is on screen — n, φ, λ, d — the message goes there and back, and then the key is broken by factoring n in front of you.',
    build: () => {
      const tab = makeTab('number-theory', 'RSA');
      tab.numberTheory = { ...tab.numberTheory, view: 'rsa', p: 61, q: 53, e: 17, message: 65 };
      return tab;
    },
  },
  {
    id: 'euclid-worst-case',
    mode: 'number-theory',
    title: 'The pair Euclid finds hardest',
    blurb:
      'Consecutive Fibonacci numbers are the worst case for the Euclidean algorithm — Lamé’s theorem — and the square tiling shows why: every quotient is 1, so nothing is ever removed quickly.',
    build: () => {
      const tab = makeTab('number-theory', 'Lamé');
      tab.numberTheory = { ...tab.numberTheory, view: 'euclid', a: 6765, b: 4181 };
      return tab;
    },
  },
  {
    id: 'zero-divisors',
    mode: 'number-theory',
    title: 'Where a ring stops being a field',
    blurb:
      'The multiplication table mod 12. The dimmed rows are the zero divisors — two non-zero numbers whose product is zero — and they are exactly the numbers sharing a factor with 12.',
    build: () => {
      const tab = makeTab('number-theory', 'Z/12');
      tab.numberTheory = { ...tab.numberTheory, view: 'modular', modulus: 12, operation: 'multiply', generator: 5 };
      return tab;
    },
  },
  {
    id: 'totient-landscape',
    mode: 'number-theory',
    title: 'The rays in Euler’s totient',
    blurb:
      'φ(n) plotted against n. The hard upper edge along n−1 is made entirely of primes; the rays below it at n/2 and n/3 are the numbers divisible by 2 and by 3. None of that is visible in the definition.',
    build: () => {
      const tab = makeTab('number-theory', 'Totient');
      tab.numberTheory = { ...tab.numberTheory, view: 'patterns', pattern: 'landscape', landscape: 'phi', spiralCount: 8000 };
      return tab;
    },
  },

  // --------------------------------------------------------------- algorithms

  {
    id: 'quicksort-worst-case',
    mode: 'algorithms',
    title: 'The input quicksort cannot handle',
    blurb:
      'Quicksort on an already-sorted array. Taking the last element as the pivot peels off one element per partition, and the fit falls from n log n to n².',
    build: () => {
      const tab = makeTab('algorithms', 'Quicksort');
      tab.algorithms = { ...tab.algorithms, family: 'sort', algorithmId: 'quick', shape: 'sorted', size: 26 };
      return tab;
    },
  },
  {
    id: 'insertion-on-nearly-sorted',
    mode: 'algorithms',
    title: 'Why the fast sorts fall back to insertion sort',
    blurb:
      'Insertion sort on nearly-ordered data. Its cost is the number of inversions rather than the size of the array, so here it beats every n log n sort in the table beside it.',
    build: () => {
      const tab = makeTab('algorithms', 'Insertion');
      tab.algorithms = { ...tab.algorithms, family: 'sort', algorithmId: 'insertion', shape: 'nearly', size: 36 };
      return tab;
    },
  },
  {
    id: 'astar-against-dijkstra',
    mode: 'algorithms',
    title: 'What A*’s heuristic actually buys',
    blurb:
      'A* on a road network. The route is identical to Dijkstra’s — the heuristic never overestimates — but far fewer junctions are settled. Switch between the two and watch the blue spread.',
    build: () => {
      const tab = makeTab('algorithms', 'A*');
      tab.algorithms = { ...tab.algorithms, family: 'path', algorithmId: 'astar', size: 40, seed: 11 };
      return tab;
    },
  },
  {
    id: 'breadth-first-is-not-cheapest',
    mode: 'algorithms',
    title: 'Fewest streets is not the same as shortest',
    blurb:
      'Breadth-first search finds the route with the fewest junctions on it, which on a map with distances is usually not the cheapest one. Compare the route cost with Dijkstra’s.',
    build: () => {
      const tab = makeTab('algorithms', 'Breadth-first');
      tab.algorithms = { ...tab.algorithms, family: 'path', algorithmId: 'bfs', size: 40, seed: 11 };
      return tab;
    },
  },
  {
    id: 'interpolation-beats-binary',
    mode: 'algorithms',
    title: 'Looking up a name in a phone book',
    blurb:
      'Interpolation search guesses where a value should be from how far along the range it sits. On evenly spread data it beats binary search; try it on "Few distinct values" and watch it collapse.',
    build: () => {
      const tab = makeTab('algorithms', 'Interpolation');
      tab.algorithms = { ...tab.algorithms, family: 'search', algorithmId: 'interpolation', size: 64 };
      return tab;
    },
  },

  // --------------------------------------------------------------------- loan

  {
    id: 'mortgage-piecewise',
    mode: 'loan',
    title: 'A mortgage when the fixed rate ends',
    blurb:
      '£500,000 owed, £2,500 of capital a month, and a rate that goes from 1.09% to 4% in two months. The balance does not notice; the interest bill nearly quadruples.',
    build: () => {
      const tab = makeTab('loan', 'Mortgage');
      tab.loan = {
        ...tab.loan,
        view: 'balance',
        world: {
          ...tab.loan.world,
          principal: 500_000,
          capitalPayment: 2_500,
          periods: [
            { id: uid('rate'), months: 2, annualRate: 1.09, label: 'Fixed' },
            { id: uid('rate'), months: 0, annualRate: 4, label: 'Reverting' },
          ],
          interestHandling: 'paid',
          conversion: 'nominal',
        },
        showRateChanges: true,
        showPayoff: true,
      };
      return tab;
    },
  },
  {
    id: 'overpayment-worth',
    mode: 'loan',
    title: 'What another £500 a month buys',
    blurb:
      'The same debt at £2,500 and at £3,000 a month, side by side. Thirty-three months and tens of thousands of pounds — and the slider prices any other figure.',
    build: () => {
      const tab = makeTab('loan', 'Overpay');
      tab.loan = {
        ...tab.loan,
        view: 'balance',
        world: {
          ...tab.loan.world,
          principal: 500_000,
          capitalPayment: 2_500,
          periods: [{ id: uid('rate'), months: 0, annualRate: 4, label: 'Fixed' }],
          interestHandling: 'paid',
        },
        compareEnabled: true,
        comparePayment: 3_000,
      };
      return tab;
    },
  },
  {
    id: 'interest-rolled-up',
    mode: 'loan',
    title: 'Interest that is not paid compounds',
    blurb:
      'The same £500,000 at 4%, with the interest added to the debt instead of paid. The term goes from 200 months to 331, and the interest bill roughly doubles.',
    build: () => {
      const tab = makeTab('loan', 'Compounding');
      tab.loan = {
        ...tab.loan,
        view: 'balance',
        world: {
          ...tab.loan.world,
          principal: 500_000,
          capitalPayment: 2_500,
          periods: [{ id: uid('rate'), months: 0, annualRate: 4, label: 'Fixed' }],
          interestHandling: 'capitalised',
        },
      };
      return tab;
    },
  },
  {
    id: 'never-clears',
    mode: 'loan',
    title: 'A payment that never clears the debt',
    blurb:
      '£500,000 at 4% costs £1,667 a month in interest alone. Pay £1,000 of capital against it and the balance climbs for ever — the mode says so rather than drawing a slow decline.',
    build: () => {
      const tab = makeTab('loan', 'Underwater');
      tab.loan = {
        ...tab.loan,
        view: 'balance',
        world: {
          ...tab.loan.world,
          principal: 500_000,
          capitalPayment: 1_000,
          periods: [{ id: uid('rate'), months: 0, annualRate: 4, label: 'Fixed' }],
          interestHandling: 'capitalised',
          maxMonths: 360,
        },
      };
      return tab;
    },
  },

  // ----------------------------------------------------------------- geometry

  {
    id: 'circumcircle',
    mode: 'geometry',
    title: 'The circumcircle of a triangle',
    blurb:
      'Three perpendicular bisectors that always meet at one point, and the circle through all three vertices. Drag any vertex — it never stops being true.',
    build: () => {
      const tab = makeTab('geometry', 'Circumcircle');
      const a = uid('g');
      const b = uid('g');
      const c = uid('g');
      const ab = uid('g');
      const bc = uid('g');
      const o = uid('g');
      tab.geometry = {
        ...tab.geometry,
        view: 'construct',
        objects: [
          geoPoint(a, -2.6, -1.5, 'A'),
          geoPoint(b, 2.8, -1, 'B'),
          geoPoint(c, 0.4, 2.3, 'C'),
          geoDerived(uid('g'), 'polygon', [a, b, c], 1),
          geoDerived(ab, 'bisector', [a, b], 4),
          geoDerived(bc, 'bisector', [b, c], 4),
          geoDerived(uid('g'), 'bisector', [c, a], 4),
          { ...geoDerived(o, 'intersection', [ab, bc], 2), label: 'O' },
          geoDerived(uid('g'), 'circle', [o, a], 2),
        ],
      };
      tab.viewport = { xMin: -6, xMax: 6, yMin: -4.2, yMax: 4.2 };
      return tab;
    },
  },
  {
    id: 'conic-family',
    mode: 'geometry',
    title: 'One definition, three curves',
    blurb:
      'A focus, a directrix and |PF| = e·d. Slide the eccentricity: below one it closes into an ellipse, at exactly one it opens into a parabola, above one it splits in two.',
    build: () => {
      const tab = makeTab('geometry', 'Conics');
      const f = uid('g');
      const d1 = uid('g');
      const d2 = uid('g');
      const dir = uid('g');
      tab.geometry = {
        ...tab.geometry,
        view: 'conics',
        eccentricity: 0.6,
        showConicDetail: true,
        objects: [
          geoPoint(f, 1, 0, 'F'),
          geoPoint(d1, -2.5, -2, ''),
          geoPoint(d2, -2.5, 2, ''),
          geoDerived(dir, 'line', [d1, d2], 5),
          { ...geoDerived(uid('g'), 'conic', [f, dir], 2), value: 0.6 },
        ],
      };
      tab.viewport = { xMin: -7, xMax: 7, yMin: -4.9, yMax: 4.9 };
      return tab;
    },
  },
  {
    id: 'thales-semicircle',
    mode: 'geometry',
    title: 'Thales: the angle in a semicircle',
    blurb:
      'P slides round a circle whose diameter is AB. The angle at P reads 90° the whole way round — select the three points and watch the number refuse to move.',
    build: () => {
      const tab = makeTab('geometry', 'Thales');
      const a = uid('g');
      const b = uid('g');
      const mid = uid('g');
      const circ = uid('g');
      const p = uid('g');
      tab.geometry = {
        ...tab.geometry,
        view: 'construct',
        objects: [
          geoPoint(a, -2.5, 0, 'A'),
          geoPoint(b, 2.5, 0, 'B'),
          { ...geoDerived(mid, 'midpoint', [a, b], 5), label: 'O' },
          geoDerived(circ, 'circle', [mid, b], 3),
          { ...geoDerived(p, 'pointOn', [circ], 1), value: 0.17, label: 'P' },
          geoDerived(uid('g'), 'segment', [a, p], 2),
          geoDerived(uid('g'), 'segment', [p, b], 2),
        ],
        selection: [a, p, b],
      };
      tab.viewport = { xMin: -4.5, xMax: 4.5, yMin: -3.2, yMax: 3.2 };
      return tab;
    },
  },
  {
    id: 'locus-midpoint',
    mode: 'geometry',
    title: 'A locus drawn by dragging',
    blurb:
      'The midpoint of a fixed point and one running round a circle. The traced path is another circle, half the size — found by moving the figure, not by algebra.',
    build: () => {
      const tab = makeTab('geometry', 'Locus');
      const o = uid('g');
      const rim = uid('g');
      const circ = uid('g');
      const driver = uid('g');
      const fixed = uid('g');
      const mid = uid('g');
      tab.geometry = {
        ...tab.geometry,
        view: 'construct',
        showLocus: true,
        locusDriver: driver,
        locusTracer: mid,
        objects: [
          geoPoint(o, -1.5, 0, 'O'),
          geoPoint(rim, 0.5, 0, ''),
          geoDerived(circ, 'circle', [o, rim], 3),
          { ...geoDerived(driver, 'pointOn', [circ], 1), value: 0.1, label: 'P' },
          geoPoint(fixed, 3, 1.5, 'Q'),
          { ...geoDerived(mid, 'midpoint', [driver, fixed], 2), label: 'M' },
          geoDerived(uid('g'), 'segment', [driver, fixed], 5),
        ],
      };
      tab.viewport = { xMin: -5, xMax: 5, yMin: -3.5, yMax: 3.5 };
      return tab;
    },
  },

  // ---------------------------------------------------------------- reactions

  {
    id: 'consecutive-reaction',
    mode: 'reactions',
    title: 'The intermediate that never wins',
    blurb:
      'A → B → C. B is in neither the reactants nor the products, rises to a maximum and falls again — and where that maximum sits depends only on the ratio of the two rate constants.',
    build: () => {
      const tab = makeTab('reactions', 'A → B → C');
      tab.reactions = {
        ...tab.reactions,
        view: 'kinetics',
        reactions: [
          { id: uid('rxn'), equation: 'A -> B', forward: 0.8, reverse: 0, activationForward: 50, activationReverse: 60, enabled: true },
          { id: uid('rxn'), equation: 'B -> C', forward: 0.15, reverse: 0, activationForward: 60, activationReverse: 70, enabled: true },
        ],
        initial: { A: 1, B: 0, C: 0 },
        duration: 40,
        samples: 500,
      };
      /* B peaks at t = ln(k₁/k₂)/(k₁ − k₂) = 2.58 s, at 0.71. Both follow from
       * the closed solution and neither is anywhere in the code — the curves
       * come out of integrating the rate laws. */
      tab.viewport = { xMin: 0, xMax: 40, yMin: -0.05, yMax: 1.05 };
      tab.timeline = { ...tab.timeline, tMax: 40, speed: playbackSpeed(40) };
      return tab;
    },
  },
  {
    id: 'le-chatelier',
    mode: 'reactions',
    title: 'Le Chatelier, watched rather than quoted',
    blurb:
      'The Haber equilibrium settles, then more nitrogen is added halfway through. Everything moves; K does not.',
    build: () => {
      const tab = makeTab('reactions', 'Le Chatelier');
      tab.reactions = {
        ...tab.reactions,
        view: 'equilibrium',
        reactions: [
          {
            id: uid('rxn'),
            equation: 'N2 + 3H2 <-> 2NH3',
            forward: 0.6,
            reverse: 0.15,
            activationForward: 60,
            activationReverse: 110,
            enabled: true,
          },
        ],
        initial: { N2: 1, H2: 3, NH3: 0 },
        duration: 30,
        samples: 600,
        // Added once the system has plainly stopped moving, so the shift after
        // it cannot be mistaken for the approach still finishing.
        perturbation: { at: 15, species: 'N2', amount: 0.5, enabled: true },
      };
      tab.viewport = { xMin: 0, xMax: 30, yMin: -0.1, yMax: 3.3 };
      tab.timeline = { ...tab.timeline, tMax: 30, speed: playbackSpeed(30) };
      return tab;
    },
  },
  {
    id: 'diprotic-titration',
    mode: 'reactions',
    title: 'A diprotic acid, two steps',
    blurb:
      'Carbonic acid against sodium hydroxide. Two equivalence points, two buffer plateaus, and the second is so much weaker that its jump nearly disappears.',
    build: () => {
      const tab = makeTab('reactions', 'Titration');
      tab.reactions = {
        ...tab.reactions,
        view: 'titration',
        acidConcentration: 0.1,
        acidVolume: 25,
        baseConcentration: 0.1,
        /* Carbonic acid: Ka₁ = 4.3×10⁻⁷ (pKa 6.37) and Ka₂ = 4.7×10⁻¹¹
         * (pKa 10.33). The plateaus sit at those two pKa values and the
         * equivalence points at 25 and 50 mL — none of which is drawn in, they
         * are what solving the charge balance at each volume produces. */
        ka: [4.3e-7, 4.7e-11],
        acidInFlask: true,
        titrantVolume: 70,
        showEquivalence: true,
        showBuffer: true,
      };
      tab.viewport = { xMin: 0, xMax: 70, yMin: 0, yMax: 14 };
      return tab;
    },
  },

  // ----------------------------------------------------------- thermodynamics

  {
    id: 'maxwell-emerges',
    mode: 'thermodynamics',
    title: 'Maxwell–Boltzmann out of nothing',
    blurb:
      'Every particle starts at exactly the same speed. Press play: collisions alone spread them onto the analytic curve, which nothing in the simulation has ever been told.',
    build: () => {
      const tab = makeTab('thermodynamics', 'Maxwell');
      tab.thermodynamics = {
        ...tab.thermodynamics,
        view: 'speeds',
        count: 900,
        boxWidth: 1.4,
        boxHeight: 1.4,
        radius: 0.014,
        temperature: 1,
        // Insulated, so the energy — and therefore the temperature the curve
        // is drawn at — never moves while the distribution forms.
        thermostat: 0,
        identicalSpeeds: true,
        histogramBins: 28,
        showMaxwell: true,
      };
      tab.timeline = { ...tab.timeline, tMax: 20, playing: true, speed: playbackSpeed(20) };
      return tab;
    },
  },
  {
    id: 'adiabatic-squeeze',
    mode: 'thermodynamics',
    title: 'Squeezing a gas hot',
    blurb:
      'The side walls close in on an insulated box. A wall moving towards a disc sends it back faster, so the gas heats — with no adiabatic formula anywhere in the calculation.',
    build: () => {
      const tab = makeTab('thermodynamics', 'Compression');
      tab.thermodynamics = {
        ...tab.thermodynamics,
        view: 'box',
        count: 420,
        boxWidth: 1.6,
        boxHeight: 1,
        radius: 0.012,
        temperature: 1,
        thermostat: 0,
        // Slow next to the collision rate, so the two directions keep sharing
        // the work and the gas stays thermalised as it is compressed.
        pistonSpeed: -0.03,
        colourBySpeed: true,
        showTrails: false,
      };
      /* γ = 2 in two dimensions, so the invariant is simply TA. Halving the
       * area doubles the temperature, and the readout shows TA holding while
       * both of its factors move. */
      tab.timeline = { ...tab.timeline, tMax: 25, playing: true, speed: playbackSpeed(25) };
      return tab;
    },
  },
  {
    id: 'otto-cycle',
    mode: 'thermodynamics',
    title: 'The petrol engine on a PV diagram',
    blurb:
      'Adiabatic squeeze, constant-volume burn, adiabatic push, constant-volume exhaust — with an efficiency that comes out of work over heat rather than out of a formula.',
    build: () => {
      const tab = makeTab('thermodynamics', 'Otto cycle');
      const R = 8.314462618;
      const dof = 5;
      const gamma = (dof + 2) / dof;
      const ratio = 8;
      const v2 = 1 / ratio;
      const t2 = 300 * ratio ** (gamma - 1);
      // Ignition triples the temperature at constant volume; the exhaust leg
      // has to come back to the starting pressure for the loop to close.
      const p3 = (1 * R * 3 * t2) / v2;
      const p1 = (1 * R * 300) / 1;
      tab.thermodynamics = {
        ...tab.thermodynamics,
        view: 'cycle',
        cycle: [
          { id: uid('leg'), kind: 'adiabatic', target: v2, label: 'Compression stroke' },
          { id: uid('leg'), kind: 'isochoric', target: p3, label: 'Ignition' },
          { id: uid('leg'), kind: 'adiabatic', target: 1, label: 'Power stroke' },
          { id: uid('leg'), kind: 'isochoric', target: p1, label: 'Exhaust' },
        ],
        startVolume: 1,
        startTemperature: 300,
        moles: 1,
        degreesOfFreedom: dof,
        showCarnot: true,
      };
      /* η = 1 − r^(1−γ) = 56.5% for a compression ratio of 8 — a closed form
       * the tracer has no access to, since it only ever integrates P dV and
       * applies the first law. */
      return tab;
    },
  },
];

// ------------------------------------------------------------------ helpers

/* Deterministic pseudo-noise in [−0.5, 0.5).
 *
 * Examples must look identical every time they are opened — a scatter plot
 * that reshuffles on each load makes the user doubt the fit rather than read
 * it — so the "measurement error" in the data examples is a fixed function of
 * the row index rather than anything drawn from a generator. */
function wobble(i: number, salt = 0): number {
  const v = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return v - Math.floor(v) - 0.5;
}

/* Small constructors so the sandbox examples above read as descriptions of a
 * bench rather than as pages of object literals. */

function mass(id: string, x: number, y: number, kg: number, label: string, colour: number): Body {
  return {
    id,
    kind: 'mass',
    x,
    y,
    vx: 0,
    vy: 0,
    mass: kg,
    radius: 0.16,
    label,
    colour: SERIES_COLOURS[colour % SERIES_COLOURS.length],
  };
}

function mechAnchor(id: string, x: number, y: number, label: string): Body {
  return { id, kind: 'anchor', x, y, vx: 0, vy: 0, mass: 0, radius: 0.1, label, colour: '#94a3b8' };
}

function rod(id: string, a: string, b: string, label: string): Link {
  return { id, kind: 'rod', a, b, length: null, stiffness: 0, damping: 0, label, colour: '#cbd5e1' };
}

function pull(body: string, size: number, angle: number, shape: PushShape, from: number, to: number | null): Push {
  return { id: `pull-${body}`, body, size, angle, shape, from, to, frequency: 1, label: 'Pull', colour: FORCE_COLOURS.push };
}

function probe(id: string, kind: Measurement['kind'], target: string, colour: number): Measurement {
  return { id, kind, target, colour: SERIES_COLOURS[colour % SERIES_COLOURS.length], visible: true };
}

function part(
  id: string,
  kind: ElementKind,
  x: number,
  y: number,
  orientation: 'h' | 'v',
  label: string,
  values: Record<string, number> = {},
  reversed = false,
): CircuitElement {
  return { id, kind, x, y, orientation, reversed, values: { ...circuitDefaults(kind), ...values }, label };
}

/** The return path: down the right-hand side, along the bottom, back up. */
function rail(width: number, bottom: number): CircuitElement[] {
  const out: CircuitElement[] = [part(uid('w'), 'wire', width, bottom, 'v', '')];
  for (let x = 0; x < width; x++) out.push(part(uid('w'), 'wire', x, bottom, 'h', ''));
  out.push(part(uid('w'), 'wire', 0, bottom, 'v', ''));
  return out;
}

/** One thing on the light bench. */
function bench(id: string, kind: OpticKind, x: number, y: number, angle: number, label: string, values: Record<string, number> = {}): Optic {
  return { id, kind, x, y, angle, label, values: { ...opticValues(kind), ...values } };
}

/** One piece of the magnets board. */
function board(id: string, kind: PieceKind, x: number, y: number, label: string, values: Record<string, number> = {}): Piece {
  return { id, kind, x, y, angle: 0, free: false, label, values: { ...pieceValues(kind), ...values } };
}

function reading(
  id: string,
  kind: ReadingKind,
  target: string,
  colour: number,
) {
  return { id, kind, target, colour: SERIES_COLOURS[colour % SERIES_COLOURS.length], visible: true };
}

// ------------------------------------------------------------------ geometry

/* A free point: the only kind that stores a position. Everything else in a
 * construction is a rule, which is why the builders below take parents rather
 * than coordinates. */
function geoPoint(id: string, x: number, y: number, label: string): GeoObject {
  return { id, kind: 'point', parents: [], x, y, label, colour: SERIES_COLOURS[0], visible: true };
}

function geoDerived(id: string, kind: GeoObject['kind'], parents: string[], colour: number): GeoObject {
  return {
    id,
    kind,
    parents,
    label: '',
    colour: SERIES_COLOURS[colour % SERIES_COLOURS.length],
    visible: true,
  };
}
