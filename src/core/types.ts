/* The document model.
 *
 * Everything a project file contains is described here, and only here. Two
 * rules keep the format durable: every field is a JSON primitive, array or
 * plain object (no Dates, no Maps, no class instances), and every mode's
 * settings live on every tab whether that mode is active or not. The second
 * rule costs a few hundred bytes per tab and buys the ability to switch a tab
 * from Statistics to Monte Carlo and back without losing what was set up in
 * either — which is what a workspace of scratch tabs actually gets used for.
 */

export const PROJECT_FORMAT = 'manifold-project';
export const PROJECT_VERSION = 1;

export type TabMode =
  | 'graphing'
  | 'statistics'
  | 'linear-algebra'
  | 'monte-carlo'
  | 'calculus'
  | 'dynamics'
  | 'fields'
  | 'fitting'
  | 'mechanics'
  | 'circuits'
  | 'magnets'
  | 'machines'
  | 'rays'
  | 'forces'
  | 'ripples'
  | 'nuclear'
  | 'heat'
  | 'quantum'
  | 'chemistry'
  | 'waves'
  | 'signals'
  | 'optimisation'
  | 'reactions'
  | 'thermodynamics'
  | 'geometry'
  | 'algorithms'
  | 'number-theory'
  | 'loan';

/* Subject areas, for the two-level pickers.
 *
 * Seventeen modes in one flat list is a wall rather than a menu: nobody reads
 * to the end of it, and the modes at the bottom may as well not exist. Two
 * levels means the first choice is between four things a scientist already has
 * a word for, and the second is a short list.
 *
 * The boundaries are conventions rather than facts — thermodynamics is taught
 * in both physics and chemistry departments, and Monte Carlo is as much a
 * computational method as a mathematical one. Where a mode could sit in two
 * places it is filed under the subject a user would look in *first*, and
 * moving one is a single edit to its entry below.
 */
export type ModeCategory =
  | 'mathematics'
  | 'physics'
  | 'chemistry'
  | 'computer-science'
  | 'data'
  | 'finance';

/** What the argument to sin/cos/tan means. Part of the document format, so it
 *  lives here rather than in the maths library that consumes it. */
export type AngleMode = 'rad' | 'deg';

export interface CategoryInfo {
  id: ModeCategory;
  name: string;
  blurb: string;
}

export const CATEGORIES: CategoryInfo[] = [
  {
    id: 'mathematics',
    name: 'Mathematics',
    blurb: 'Curves and constructions, algebra, calculus, probability and the behaviour of systems.',
  },
  {
    id: 'physics',
    name: 'Physics',
    blurb: 'Benches you build and run: bodies, circuits, waves and quantum states.',
  },
  {
    id: 'chemistry',
    name: 'Chemistry',
    blurb: 'The elements, reactions in time, and the gas laws from the particles up.',
  },
  {
    id: 'computer-science',
    name: 'Computer Science',
    blurb: 'How a machine actually does it, one operation at a time, and what that costs.',
  },
  {
    id: 'data',
    name: 'Data & Computation',
    blurb: 'Getting an answer out of measurements: fitting, signals and optimisation.',
  },
  {
    id: 'finance',
    name: 'Finance',
    blurb: 'Money over time: what a debt costs, and what changes it.',
  },
];

export const CATEGORY_BY_ID = new Map(CATEGORIES.map((c) => [c.id, c]));

export interface ModeInfo {
  id: TabMode;
  category: ModeCategory;
  name: string;
  short: string;
  blurb: string;
  /** Whether the tab's main surface is the 2D plotter, a 3D scene, or its own. */
  surface: '2d' | '3d' | 'custom';
  supportsTimeline: boolean;
  /** What the clock is measured in. Seconds unless the physics says otherwise
   * — a wavepacket crosses a nanometre in about a femtosecond, and a timeline
   * reading "4.73 s" over a twenty-femtosecond run is not a rounding issue,
   * it is the wrong quantity. */
  timeUnit?: string;
}

export const MODES: ModeInfo[] = [
  {
    id: 'graphing',
    category: 'mathematics',
    name: 'Graphing',
    short: 'Graph',
    blurb: 'Functions, parametric and polar curves, implicit relations and inequalities.',
    surface: '2d',
    supportsTimeline: true,
  },
  {
    id: 'statistics',
    category: 'mathematics',
    name: 'Statistics & Probability',
    short: 'Stats',
    blurb: 'Distributions with interactive tails, critical values and hypothesis tests.',
    surface: '2d',
    supportsTimeline: false,
  },
  {
    id: 'linear-algebra',
    category: 'mathematics',
    name: 'Linear Algebra',
    short: 'Linear',
    blurb: 'Transformation sandbox, matrix calculator and 3D planes with exact intersections.',
    surface: 'custom',
    supportsTimeline: true,
  },
  {
    id: 'monte-carlo',
    category: 'mathematics',
    name: 'Monte Carlo & Simulation',
    short: 'Monte Carlo',
    blurb: 'Stochastic path simulation with fan charts, terminal distributions and risk measures.',
    surface: '2d',
    supportsTimeline: true,
  },
  {
    id: 'calculus',
    category: 'mathematics',
    name: 'Calculus & ODEs',
    short: 'Calculus',
    blurb: 'Derivatives, integrals, Riemann sums, Taylor series, slope fields and phase portraits.',
    surface: '2d',
    supportsTimeline: true,
  },
  {
    id: 'dynamics',
    category: 'mathematics',
    name: 'Dynamical Systems',
    short: 'Dynamics',
    blurb: 'Iterated maps, cobwebs, bifurcation diagrams and escape-time fractals.',
    surface: 'custom',
    supportsTimeline: true,
  },
  {
    id: 'fields',
    category: 'mathematics',
    name: 'Vector Fields & PDEs',
    short: 'Fields',
    blurb: 'Arrow grids, streamlines, particle advection and the heat and wave equations.',
    surface: '2d',
    supportsTimeline: true,
  },
  {
    id: 'fitting',
    category: 'data',
    name: 'Data & Regression',
    short: 'Data',
    blurb: 'Import data, fit linear, polynomial and nonlinear models, and read the diagnostics.',
    surface: '2d',
    supportsTimeline: false,
  },
  {
    id: 'mechanics',
    category: 'physics',
    name: 'Mechanics Sandbox',
    short: 'Mechanics',
    blurb: 'Build pendulums, springs, ramps and pulleys, then run them and measure what happens.',
    surface: 'custom',
    supportsTimeline: true,
  },
  {
    id: 'circuits',
    category: 'physics',
    name: 'Electronics Sandbox',
    short: 'Circuits',
    blurb: 'Wire up cells, resistors, capacitors and LEDs, then watch the currents and voltages.',
    surface: 'custom',
    supportsTimeline: true,
  },
  {
    id: 'rays',
    category: 'physics',
    name: 'Rays, Lenses & Colour',
    short: 'Rays',
    blurb: 'A ray box with mirrors, blocks and prisms, angles measured as you go. Lens diagrams, filters and coloured surfaces, and earthquake waves through the Earth.',
    surface: 'custom',
    supportsTimeline: true,
  },
  {
    id: 'heat',
    category: 'physics',
    name: 'Heating & States of Matter',
    short: 'Heating',
    blurb: 'Particles that attract, so they freeze, melt and boil. Heaters, joulemeters and heating curves for real substances, warmth through walls, and bodies warmed by radiation alone.',
    surface: 'custom',
    supportsTimeline: true,
  },
  {
    id: 'nuclear',
    category: 'physics',
    name: 'Atoms & Nuclei',
    short: 'Nuclear',
    blurb: 'Build atoms, isotopes and ions. Electrons changing level. Alphas at gold foil, radiation and what stops it, random decay, decay equations, and chain reactions with control rods to move.',
    surface: 'custom',
    supportsTimeline: true,
  },
  {
    id: 'ripples',
    category: 'physics',
    name: 'Ripples & Particle Waves',
    short: 'Ripples',
    blurb: 'A ripple tank seen from above, with a dipper, barriers, gaps and shallow water. And the particles of the air, a rope and a pond as a wave goes through them.',
    surface: 'custom',
    supportsTimeline: true,
  },
  {
    id: 'forces',
    category: 'physics',
    name: 'Moments, Pressure & Orbits',
    short: 'Forces',
    blurb: 'Beams to balance, levers and gears. Pressure growing with depth, and what floats or sinks. Satellites and planets held in orbit, or not, by gravity.',
    surface: 'custom',
    supportsTimeline: true,
  },
  {
    id: 'magnets',
    category: 'physics',
    name: 'Magnets & Charges',
    short: 'Magnets',
    blurb:
      'Magnets, coils, wires and iron to push about, with the field lines and the forces worked out as you go. Charges and plates likewise, and static electricity up to the spark.',
    surface: 'custom',
    supportsTimeline: true,
  },
  {
    id: 'machines',
    category: 'physics',
    name: 'Motors, Generators & Transformers',
    short: 'Machines',
    blurb: 'The force on a wire, a coil that is a motor or a generator, a magnet and a coil, a loudspeaker, a transformer and the National Grid.',
    surface: 'custom',
    supportsTimeline: true,
  },
  {
    id: 'quantum',
    category: 'physics',
    name: 'Quantum Mechanics',
    short: 'Quantum',
    blurb: 'Draw wells and barriers, find the bound states, launch a wavepacket and watch it tunnel.',
    surface: 'custom',
    supportsTimeline: true,
    timeUnit: 'fs',
  },
  {
    id: 'chemistry',
    category: 'chemistry',
    name: 'Periodic Table',
    short: 'Elements',
    blurb: 'The table by any property, with each element opened up into its shells and orbitals.',
    surface: 'custom',
    supportsTimeline: false,
  },
  {
    id: 'waves',
    category: 'physics',
    name: 'Waves & Optics',
    short: 'Waves',
    blurb: 'Waves on five media, diffraction through any aperture you draw, and rays through real lenses.',
    surface: 'custom',
    supportsTimeline: true,
  },
  {
    id: 'signals',
    category: 'data',
    name: 'Signal Processing',
    short: 'Signals',
    blurb: 'Spectra, spectrograms, filters with their poles and Bode plots, and aliasing you can hear coming.',
    surface: 'custom',
    supportsTimeline: false,
  },
  {
    id: 'optimisation',
    category: 'data',
    name: 'Optimisation',
    short: 'Optimise',
    blurb: 'Linear programs with the simplex path across the feasible region, gradient descent, and Lagrange multipliers drawn.',
    surface: 'custom',
    supportsTimeline: false,
  },
  {
    id: 'reactions',
    category: 'chemistry',
    name: 'Chemical Reactions',
    short: 'Kinetics',
    blurb: 'Reaction networks integrated as ODEs, equilibria you can perturb, titration curves and Arrhenius.',
    surface: 'custom',
    supportsTimeline: true,
  },
  {
    id: 'loan',
    category: 'finance',
    name: 'Loan Interest',
    short: 'Loan',
    blurb: 'A debt month by month: the balance, the interest each month, and what it all adds up to.',
    surface: '2d',
    supportsTimeline: false,
  },
  {
    id: 'geometry',
    category: 'mathematics',
    name: 'Geometry & Constructions',
    short: 'Geometry',
    blurb: 'Compass and straightedge, arrows, lengths, angles and bearings, conics, transformations, and figures that hold together when you drag them.',
    surface: '2d',
    supportsTimeline: true,
  },
  {
    id: 'number-theory',
    category: 'mathematics',
    name: 'Number Theory & Cryptography',
    short: 'Numbers',
    blurb:
      'Modular arithmetic you can read off a table, Euclid as a sequence of divisions, primality tests with their working shown, RSA on numbers small enough to follow, and the patterns the integers make.',
    surface: '2d',
    supportsTimeline: true,
  },
  {
    id: 'algorithms',
    category: 'computer-science',
    name: 'Algorithms',
    short: 'Algorithms',
    blurb:
      'Sorting, searching and pathfinding, animated one operation at a time, with the code beside them in five languages and the cost measured as it runs.',
    surface: '2d',
    supportsTimeline: true,
  },
  {
    id: 'thermodynamics',
    category: 'chemistry',
    name: 'Thermodynamics',
    short: 'Thermo',
    blurb: 'A box of particles you compress and heat, Maxwell–Boltzmann emerging from it, and PV cycles.',
    surface: 'custom',
    supportsTimeline: true,
  },
];

export const MODE_BY_ID = new Map(MODES.map((m) => [m.id, m]));

// ------------------------------------------------------------------ shared pieces

export interface Viewport {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

export interface Camera3D {
  /** Azimuth and elevation in radians, plus orbit distance. */
  theta: number;
  phi: number;
  distance: number;
  target: [number, number, number];
}

export type AnimationMode = 'loop' | 'pingpong' | 'once';

export interface Parameter {
  id: string;
  /** The variable name expressions refer to. */
  name: string;
  /** What it stands for, with its unit: "reaction time (s)". Shown on the slider. */
  meaning: string;
  value: number;
  min: number;
  max: number;
  step: number;
  /** When set, the parameter sweeps its range on the shared clock. */
  animated: boolean;
  /** Seconds for one full sweep. */
  period: number;
  animationMode: AnimationMode;
}

export type ExpressionKind =
  | 'function'
  | 'parametric'
  | 'polar'
  | 'implicit'
  | 'inequality'
  | 'points'
  | 'sequence'
  | 'label'
  | 'definition';

/* The variables each kind of expression has bound for it during evaluation.
 *
 * A polar curve accepts three spellings of one angle, because a student types
 * whichever their keyboard offers and all three mean the same thing. This list
 * is the single source of truth for two things that have to agree: what the
 * sampler writes the sample value into, and what the sidebar treats as already
 * defined. When those two disagree, an expression naming a variable that
 * nothing binds does not fail — it reads zero and draws a confident, wrong
 * picture, which is far worse than an error message.
 */
export const BOUND_VARIABLES: Record<ExpressionKind, readonly string[]> = {
  function: ['x'],
  parametric: ['t'],
  polar: ['θ', 'theta', 't'],
  implicit: ['x', 'y'],
  inequality: ['x', 'y'],
  points: [],
  // `u` is the term before, so that u → 2u + 1 can be written as it is said.
  sequence: ['n', 'u'],
  label: [],
  definition: [],
};

export type LineStyle = 'solid' | 'dashed' | 'dotted';

/** `none` leaves only the line, for points that are joined. */
export type PointShape = 'circle' | 'square' | 'cross' | 'ring' | 'none';

export interface ExpressionItem {
  id: string;
  kind: ExpressionKind;
  /** The primary expression, or x(t) for parametric, or the definition text.
   *  For a text label, how far across it goes. */
  source: string;
  /** y(t) for parametric curves; how far up for a text label; the first term
   *  of a sequence whose rule needs one. */
  source2: string;
  /** Parameter range for parametric and polar curves, and the first and last
   *  n of a sequence. */
  tMin: number;
  tMax: number;
  /** Gap between one n and the next in a sequence. */
  step: number;
  /** Where a function starts and stops, as expressions so that a slider can
   *  move them. Blank means it goes on for ever. */
  from: string;
  to: string;
  colour: string;
  visible: boolean;
  width: number;
  style: LineStyle;
  /** Shade the region under a curve or a joined line. */
  fill: boolean;
  /** Overlay the numerical derivative. */
  showDerivative: boolean;
  /** Shade and report a definite integral. */
  showIntegral: boolean;
  integralFrom: number;
  integralTo: number;
  /** Mark roots, extrema and y-intercepts. */
  showFeatures: boolean;
  /** Join the points of a list or a sequence with straight lines. */
  joined: boolean;
  pointShape: PointShape;
  /** Half the length of each error bar, in x and y. Blank means none. */
  errorX: string;
  errorY: string;
  /** Plot the running total of a sequence rather than its terms. */
  runningTotal: boolean;
  /** Mark the place a text label is about with a dot. */
  dot: boolean;
  /** Give it a line in the key. Off for guide lines, which are not a thing
   *  being compared with the others. */
  inKey: boolean;
  /** The name in the key, or the words of a text label. `{a}` in it is
   *  replaced by the value of a. */
  label: string;
}

export type KeyPlace = 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left' | 'hidden';

/** What the axes of a graph say, for modes whose axes have no meaning of their own. */
export interface AxesConfig {
  /** Quantity and unit, such as "time (s)". Blank keeps the mode's own name. */
  xName: string;
  yName: string;
  /** Off for a sketch graph, where the shape matters and the values do not. */
  xNumbers: boolean;
  yNumbers: boolean;
  /** Which corner the key goes in. */
  key: KeyPlace;
}

export interface Timeline {
  t: number;
  tMin: number;
  tMax: number;
  playing: boolean;
  /** Playback rate multiplier. */
  speed: number;
  mode: AnimationMode;
}

// ------------------------------------------------------------------ per-mode settings

export type TailMode = 'none' | 'left' | 'right' | 'two' | 'between' | 'outside';

export interface StatisticsConfig {
  distributionId: string;
  params: Record<string, number>;
  /** Plot the density/mass, or the cumulative function. */
  view: 'pdf' | 'cdf';
  tail: TailMode;
  /** Boundaries for the shaded region, in the variable's own units. */
  lower: number;
  upper: number;
  /** Drive the shading from a probability instead of a cut-off. */
  driveBy: 'value' | 'probability';
  probability: number;
  /** Overlay a second distribution for comparison. */
  compareId: string | null;
  compareParams: Record<string, number>;
  /** Pasted or imported sample data. */
  dataA: number[];
  dataB: number[];
  dataLabelA: string;
  dataLabelB: string;
  showHistogram: boolean;
  showKde: boolean;
  binRule: 'auto' | 'sturges' | 'scott' | 'freedman' | 'sqrt' | 'fixed';
  binCount: number;
  testId: 'none' | 'oneSampleT' | 'twoSampleT' | 'pairedT' | 'zTest' | 'correlation' | 'normality';
  testMu0: number;
  testSigma: number;
  testTail: 'two' | 'left' | 'right';
  confidence: number;
  pooled: boolean;
}

export type LinAlgView = 'transform2d' | 'transform3d' | 'planes' | 'calculator';

export interface LinAlgConfig {
  view: LinAlgView;
  /** The 2×2 transformation being visualised. */
  matrix2: number[][];
  /** The 3×3 transformation for the 3D sandbox. */
  matrix3: number[][];
  /** How far along the identity → matrix interpolation the view is. */
  progress: number;
  showEigenvectors: boolean;
  showUnitSquare: boolean;
  showGrid: boolean;
  showDeterminant: boolean;
  /** Extra vectors the user has added to watch transform. */
  vectors: { id: string; v: number[]; colour: string; label: string }[];
  planes: { id: string; a: number; b: number; c: number; d: number; colour: string; visible: boolean }[];
  /** The matrix in the standalone calculator, which may be non-square. */
  calcMatrix: number[][];
  calcVector: number[];
  showRrefSteps: boolean;
}

export interface MonteCarloConfig {
  processId: string;
  params: Record<string, number>;
  steps: number;
  paths: number;
  seed: string;
  antithetic: boolean;
  /** How many individual paths to draw behind the bands. */
  visiblePaths: number;
  showBands: boolean;
  showMean: boolean;
  bandLevels: number[];
  logScale: boolean;
  barrier: number | null;
  /** Custom SDE expressions, used when processId is 'custom'. */
  customDrift: string;
  customDiffusion: string;
  customX0: number;
  customT: number;
  /** Secondary panel: terminal histogram, convergence, or π estimation. */
  panel: 'terminal' | 'convergence' | 'integration';
  integrationSamples: number;
  integrationRegion: string;
}

export type CalculusView = 'analysis' | 'riemann' | 'taylor' | 'slopefield' | 'phase';

export interface CalculusConfig {
  view: CalculusView;
  f: string;
  a: number;
  b: number;
  riemannN: number;
  riemannRule: 'left' | 'right' | 'midpoint' | 'trapezoid' | 'simpson';
  taylorCentre: number;
  taylorOrder: number;
  /** dy/dx = g(x, y) for the slope field. */
  slopeExpr: string;
  /** Initial conditions whose trajectories are drawn on the slope field. */
  slopeSeeds: { id: string; x: number; y: number; colour: string }[];
  /** A planar system x' = P(x,y), y' = Q(x,y). */
  systemP: string;
  systemQ: string;
  phaseSeeds: { id: string; x: number; y: number; colour: string }[];
  showNullclines: boolean;
  showEquilibria: boolean;
  solver: 'rk4' | 'dopri5';
  odeSteps: number;
  odeDuration: number;
}

export type DynamicsView = 'orbit' | 'bifurcation' | 'fractal';

export interface DynamicsConfig {
  view: DynamicsView;
  mapId: string;
  r: number;
  x0: number;
  cobwebSteps: number;
  transient: number;
  samples: number;
  bifurcationRMin: number;
  bifurcationRMax: number;
  showLyapunov: boolean;
  fractalKind: string;
  fractalCentreX: number;
  fractalCentreY: number;
  fractalScale: number;
  maxIterations: number;
  juliaRe: number;
  juliaIm: number;
  power: number;
  palette: string;
  colourPeriod: number;
  colourOffset: number;
  interior: 'black' | 'trap';
}

export type FieldsView = 'vector' | 'heat1d' | 'wave1d' | 'heat2d' | 'wave2d';

export interface FieldsConfig {
  view: FieldsView;
  p: string;
  q: string;
  display: 'arrows' | 'streamlines' | 'particles';
  arrowDensity: number;
  lengthMode: 'uniform' | 'scaled';
  streamlineCount: number;
  particleCount: number;
  particleSpeed: number;
  scalarOverlay: 'none' | 'magnitude' | 'divergence' | 'curl';
  /** PDE settings. */
  coefficient: number;
  nodes: number;
  pdeFrames: number;
  pdeDuration: number;
  boundary: 'dirichlet' | 'neumann' | 'periodic';
  initialCondition: string;
  initialVelocity: string;
}

export interface FittingConfig {
  /** Column-oriented data so a CSV maps onto it directly. */
  columns: string[];
  rows: (number | string)[][];
  xColumn: number;
  yColumn: number;
  /** Other columns plotted against the same x, each fitted on its own. */
  moreY: number[];
  /** Error bars: a column holding a size for each point, or −1 to use one
   *  fixed size for them all. Zero is no error bar. */
  xErrorColumn: number;
  xErrorFixed: number;
  yErrorColumn: number;
  yErrorFixed: number;
  /** The steepest and shallowest straight lines through every error bar. */
  showExtremes: boolean;
  showFit: boolean;
  model: 'linear' | 'polynomial' | 'nonlinear';
  degree: number;
  nonlinearId: string;
  showResiduals: boolean;
  showBand: boolean;
  confidence: number;
  pointSize: number;
  pointShape: Exclude<PointShape, 'none'>;
  sourceName: string;
}

/* The two sandboxes keep their scene in the physics engines' own types rather
 * than mirroring them here. Those types are already plain JSON — numbers,
 * strings and arrays of them — which is the only thing this file actually
 * requires, and a parallel definition would be one more place for the two to
 * drift apart. */

export type MechanicsTool =
  | 'select'
  | 'mass'
  | 'anchor'
  | 'rod'
  | 'rope'
  | 'spring'
  | 'surface'
  | 'pulley'
  | 'push';

/** How the forces on a mass are laid out: each from its edge; each split into
 * level and upright parts, or into parts along and square to the surface it is
 * on; or end to end so they add up. */
export type ForceLayout = 'apart' | 'parts' | 'slope' | 'chain';

export interface MechanicsConfig {
  world: import('./physics/mechanics').MechanicsWorld;
  measurements: import('./physics/mechanics').Measurement[];
  tool: MechanicsTool;
  selectedId: string | null;
  /** Grid spacing in metres; 0 places freely. */
  snap: number;
  showForces: boolean;
  /** The name and size of each force, beside its arrow. */
  showForceValues: boolean;
  /** The one force that would do the same as all of them. */
  showResultant: boolean;
  /** The other half of each pair, on the surface, peg or fixed point. */
  showForcePairs: boolean;
  forceLayout: ForceLayout;
  /** Id of the one mass whose forces are drawn; empty for all of them. */
  forcesOn: string;
  /** The force in newtons drawn as a full-length arrow; 0 picks one to suit
   * the run. Set it to compare two scenes at the same scale. */
  forceScale: number;
  showVelocities: boolean;
  showTrails: boolean;
  showEnergy: boolean;
  /** Momentum just before and just after the last collision. */
  showImpact: boolean;
  showEquations: boolean;
  /** Names, masses and friction coefficients written on the bench itself. */
  showValues: boolean;
  /** Plot measurements against time, or one against another. */
  plotMode: 'time' | 'phase';
  phaseX: string;
  phaseY: string;
}

/** A setting kept beside the readings, where it can be changed without opening
 * the controls: "temperature", "light", or a part's id, a dot and the name of
 * its value. The ends are the part's own unless the scene narrows them. */
export interface Dial {
  id: string;
  min: number | null;
  max: number | null;
}

export interface CircuitConfig {
  world: import('./physics/circuit').CircuitWorld;
  readings: import('./physics/circuit').Reading[];
  dials: Dial[];
  /** Readings taken by hand in the steady state, each by the id of the reading
   * it came from. */
  taken: Record<string, number>[];
  /** Plot readings against time, or one against another. */
  plotMode: 'time' | 'phase';
  phaseX: string;
  phaseY: string;
  /** The palette item armed for placement, or 'select'. */
  tool: string;
  orientation: 'h' | 'v';
  selectedId: string | null;
  showCurrent: boolean;
  /** Which way the animated dots travel: with the conventional current, or
   * with the electrons, which drift the other way. */
  flowMode: 'conventional' | 'electron';
  showNodeVoltages: boolean;
  /** What each part is called, and what its value is or its meter reads. */
  showNames: boolean;
  showValues: boolean;
  showEquations: boolean;
  /** Steady state, or the transient played against the clock. */
  analysis: 'dc' | 'transient';
}

export interface QuantumConfig {
  world: import('./physics/quantum').QuantumWorld;
  /** Which feature of the potential is selected for editing. */
  selectedId: string | null;
  /** What clicking the canvas adds. */
  tool: 'select' | import('./physics/quantum').FeatureKind;
  /** Which rung of the energy ladder is highlighted. */
  level: number;
  /** Draw |ψ|² rather than ψ. */
  probability: boolean;
  /** Offset each state to sit on its own energy, the way textbooks draw it. */
  stacked: boolean;
  showEquations: boolean;
  /** Vertical exaggeration of the wavefunctions against the energy axis. */
  scale: number;
}

export interface WavesConfig {
  world: import('./physics/waves').WaveWorld;
  /** Selected slit or optical surface. */
  selectedId: string | null;
  /** Draw the Fraunhofer formula over the computed pattern, where one applies. */
  showAnalytic: boolean;
  showEquations: boolean;
  /** Intensity on a log scale, so the faint outer fringes are visible. */
  logIntensity: boolean;
}

export interface SignalsConfig {
  view: 'spectrum' | 'spectrogram' | 'filter' | 'sampling';
  /** The signal, as an expression in t (seconds). */
  expression: string;
  sampleRate: number;
  duration: number;
  window: import('./math/fft').WindowName;
  /** Standard deviation of added noise, in the signal's own units. */
  noise: number;
  seed: string;
  /** Samples pasted in as numbers, used instead of the expression. */
  data: number[];
  useData: boolean;
  filter: import('./math/signal').FilterSpec;
  /** Run the signal through the filter before looking at it. */
  filtered: boolean;
  logFrequency: boolean;
  decibels: boolean;
  windowSize: number;
  /** The deliberate-undersampling demonstration. */
  toneFrequency: number;
  sampleFrequency: number;
}

export interface OptimisationConfig {
  view: 'linear' | 'descent' | 'lagrange';
  // ---- linear programming
  program: import('./math/optimise').LinearProgram;
  /** How far along the simplex path the picture has been stepped. */
  simplexStep: number;
  showRegion: boolean;
  /** Draw the objective's level line through the current corner. */
  showObjectiveLine: boolean;
  // ---- gradient descent
  surface: string;
  method: import('./math/optimise').DescentMethod;
  rate: number;
  momentum: number;
  descentSteps: number;
  startX: number;
  startY: number;
  showContours: boolean;
  contourCount: number;
  // ---- Lagrange
  objective: string;
  constraint: string;
  showGradients: boolean;
  showEquations: boolean;
}

/** What clicking on the canvas currently does. */
export type GeoTool =
  | 'select'
  | 'point'
  | 'pointOn'
  | 'intersection'
  | 'segment'
  | 'line'
  | 'ray'
  | 'circle'
  | 'midpoint'
  | 'bisector'
  | 'perpendicular'
  | 'parallel'
  | 'angleBisector'
  | 'polygon'
  | 'shape'
  | 'vector'
  | 'resultant'
  | 'across'
  | 'up'
  | 'path'
  | 'trail'
  | 'length'
  | 'angle'
  | 'bearing'
  | 'area'
  | 'conic'
  | 'reflect'
  | 'rotate'
  | 'translate'
  | 'dilate';

export interface GeometryConfig {
  /** Which group of tools the panel offers. All three share one figure. */
  view: 'construct' | 'measure' | 'conics' | 'transform';
  objects: import('./math/geometry').GeoObject[];
  tool: GeoTool;
  /** Ids picked so far towards the armed tool's parents. */
  selection: string[];
  showLabels: boolean;
  /** Trace what one point sweeps out as another runs along its path. */
  showLocus: boolean;
  locusDriver: string | null;
  locusTracer: string | null;
  /** Degrees, for the rotation tool. */
  rotateAngle: number;
  /** Factor, for the dilation tool. */
  dilateFactor: number;
  /** Eccentricity given to the next conic. */
  eccentricity: number;
  /** Draw the axes, foci and asymptotes of any conic in the figure. */
  showConicDetail: boolean;
  /** What one square stands for: `5` and `km`, say, for a scale drawing. */
  squareIs: number;
  unit: string;
  /** Points that are dragged or put down land on multiples of this. Zero is anywhere. */
  snap: number;
  /** A point on a path that the clock carries along it. */
  runner: string | null;
  showEquations: boolean;
}

export interface NumberTheoryConfig {
  view: 'modular' | 'euclid' | 'primes' | 'rsa' | 'patterns';

  /* Modular arithmetic. Every number here is small on purpose: the table is
   * meant to be read, and beyond about forty rows it is a texture. */
  modulus: number;
  operation: 'multiply' | 'add' | 'power';
  /** The element whose powers and order the panel works out. */
  generator: number;
  showUnits: boolean;

  /** Euclid: the pair whose gcd is being taken. */
  a: number;
  b: number;

  /** Primes: which of the three things this view is doing. */
  primeView: 'sieve' | 'test' | 'factor';
  sieveLimit: number;
  candidate: number;
  witnessBase: number;

  /* RSA. Stored as numbers because that is what the sliders and boxes carry;
   * the arithmetic is done in bigint, where it is exact. */
  p: number;
  q: number;
  e: number;
  message: number;
  revealPrivate: boolean;

  /** Patterns: which picture, and how much of it. */
  pattern: 'ulam' | 'residues' | 'landscape';
  spiralCount: number;
  landscape: 'tau' | 'sigma' | 'phi' | 'omega';
  /** Overlay a quadratic's values on the spiral — the prime-rich diagonals. */
  showQuadratic: boolean;
}

export interface AlgorithmsConfig {
  family: import('./cs/algorithms').Family;
  /** Which algorithm in that family, or 'custom' for code with no catalogue entry. */
  algorithmId: string;
  /** The listing on screen. Only Python is executed; see cs/algorithms.ts. */
  language: import('./cs/algorithms').Language;
  /**
   * The Python actually run, when the user has edited it.
   *
   * Empty means "whatever the catalogue says", which is what keeps a saved
   * project up to date with a later correction to a built-in algorithm. As soon
   * as one character is changed the edited text is stored in full, because at
   * that point it is the user's work and no longer ours to revise.
   */
  source: string;
  /** Elements in the array, or nodes in the graph. */
  size: number;
  shape: import('./cs/datasets').ArrayShape;
  seed: number;
  /** Measure the cost at a ladder of sizes and fit a curve to it. */
  measure: boolean;
  /** Run every other algorithm in the family on the same input, for the table. */
  compareAll: boolean;
}

export interface LoanConfig {
  view: 'balance' | 'monthly' | 'cumulative' | 'schedule';
  world: import('./finance/loan').LoanWorld;
  /** Mark where a rate changes, and where the loan clears. */
  showRateChanges: boolean;
  showPayoff: boolean;
  /** A second payment level, drawn alongside, to price an overpayment. */
  compareEnabled: boolean;
  comparePayment: number;
  /** Currency prefix for the axis and the readouts. Cosmetic only. */
  currency: string;
}

export interface ReactionsConfig {
  view: 'kinetics' | 'equilibrium' | 'titration' | 'arrhenius';
  reactions: import('./chemistry/reactions').Reaction[];
  /** Starting concentration per species, by name. */
  initial: Record<string, number>;
  duration: number;
  samples: number;
  /** Rate constants from the Arrhenius equation rather than typed directly. */
  useArrhenius: boolean;
  temperature: number;
  perturbation: import('./chemistry/reactions').Perturbation;
  showEquilibrium: boolean;
  logScale: boolean;
  // ---- titration
  acidConcentration: number;
  acidVolume: number;
  baseConcentration: number;
  /** Successive Ka values, strongest first. */
  ka: number[];
  acidInFlask: boolean;
  titrantVolume: number;
  showEquivalence: boolean;
  showBuffer: boolean;
  // ---- Arrhenius
  arrheniusFrom: number;
  arrheniusTo: number;
}

/** Magnets and charges: what the space around them is like, and what they do to
 * one another. */
export interface MagnetsConfig {
  view: 'magnets' | 'charges' | import('./physics/charges').StaticView;
  tool: 'select' | import('./physics/magnets').PieceKind | import('./physics/charges').ChargeKind;
  pieces: import('./physics/magnets').Piece[];
  charges: import('./physics/charges').ChargePiece[];
  selectedId: string | null;
  showLines: boolean;
  /** How many field lines: across the board for magnets, from the largest charge for charges. */
  lines: number;
  /** The flux between neighbouring lines, in webers per metre, once it has been
   * fixed: then a stronger magnet has more lines. Null spaces them to fit. */
  lineScale: number | null;
  /** A grid of arrows, all one length, pointing along the field. */
  showArrows: boolean;
  showForces: boolean;
  showPotential: boolean;
  showNames: boolean;
  /** Dots left by a plotting compass, in centimetres. */
  marks: { x: number; y: number }[];
  /** Settings of the views that are not boards, under `view.key`. */
  values: Record<string, number>;
  rod: import('./physics/charges').RodKind;
  dials: Dial[];
  showEquations: boolean;
}

/** Motors, generators, transformers and their relations. */
export interface MachinesConfig {
  view: import('./physics/machines').MachineView;
  values: Record<string, number>;
  choices: Record<string, string>;
  dials: Dial[];
  /** Which of the machine's quantities are charted, under `view.id`. */
  charted: string[];
  /** Where the machine is seen from, in degrees. */
  yaw: number;
  pitch: number;
  showField: boolean;
  showForces: boolean;
  showCurrent: boolean;
  showNames: boolean;
  showEquations: boolean;
}

/** What every mode made of several pictures keeps. */
export interface ViewedConfig<V extends string> {
  view: V;
  /** Under `view.key`, so that every view keeps its own. */
  values: Record<string, number>;
  choices: Record<string, string>;
  /** Numbers and choices kept beside the readings, by the same names. */
  dials: Dial[];
  /** Readings written down by hand, one entry for each column of each row. */
  taken: Record<string, number>[];
  up: string;
  across: string;
  showEquations: boolean;
}

/** Light on a bench, lenses, colour, and earthquake waves. */
export interface RaysConfig {
  view: import('./physics/rayViews').RayView;
  tool: 'select' | import('./physics/optics').OpticKind;
  optics: import('./physics/optics').Optic[];
  selectedId: string | null;
  values: Record<string, number>;
  choices: Record<string, string>;
  dials: Dial[];
  /** Angles written down by hand, one entry for each reading of each row. */
  taken: Record<string, number>[];
  /** Which angle is plotted up and which across. */
  up: string;
  across: string;
  showAngles: boolean;
  /** Follow the weaker ray at each surface as well. */
  showPartial: boolean;
  showFronts: boolean;
  showNames: boolean;
  showEquations: boolean;
}

/** Heating & States of Matter. */
export interface HeatConfig extends ViewedConfig<import('./physics/heatViews').HeatView> {
}

/** Atoms & Nuclei. */
export interface NuclearConfig extends ViewedConfig<import('./physics/nuclearViews').NuclearView> {
}

/** Ripples & Particle Waves. */
export interface RipplesConfig extends ViewedConfig<import('./physics/rippleViews').RippleView> {
}

/** Moments, Pressure & Orbits. */
export interface ForcesConfig extends ViewedConfig<import('./physics/forceViews').ForceView> {
}

export interface ThermoConfig {
  view: 'box' | 'speeds' | 'cycle' | 'gaslaw';
  count: number;
  boxWidth: number;
  boxHeight: number;
  radius: number;
  particleMass: number;
  temperature: number;
  /** Zero for a perfectly insulated box, which is what adiabatic needs. */
  thermostat: number;
  gravity: number;
  seed: string;
  /** Every particle at the same speed, so the distribution has to form. */
  identicalSpeeds: boolean;
  /** Rate the walls move, negative to compress. */
  pistonSpeed: number;
  histogramBins: number;
  showMaxwell: boolean;
  showTrails: boolean;
  colourBySpeed: boolean;
  // ---- PV cycle
  cycle: import('./physics/thermo').CycleLeg[];
  startVolume: number;
  startTemperature: number;
  moles: number;
  degreesOfFreedom: number;
  showCarnot: boolean;
}

export type ElementProperty =
  | 'category'
  | 'mass'
  | 'radius'
  | 'electronegativity'
  | 'ionisation'
  | 'affinity'
  | 'melting'
  | 'boiling'
  | 'density'
  | 'abundance'
  | 'discovered';

export interface ChemistryConfig {
  /** Atomic number of the element on show. */
  selected: number;
  colourBy: ElementProperty;
  plotProperty: ElementProperty;
  /** Bohr shells, or the probability cloud of the outermost subshell. */
  atomView: 'shells' | 'orbital';
  /** Which orbital the cloud shows, when it is not the outermost one. */
  orbital: string;
  showTrend: boolean;
  /** Electrons go round. Off for a still picture, and for a screenshot. */
  animate: boolean;
}

// ------------------------------------------------------------------ tab & project

export interface TabState {
  id: string;
  name: string;
  mode: TabMode;
  viewport: Viewport;
  camera: Camera3D;
  parameters: Parameter[];
  expressions: ExpressionItem[];
  timeline: Timeline;
  showGrid: boolean;
  showMinorGrid: boolean;
  showAxes: boolean;
  showCrosshair: boolean;
  /** Lock the y scale to the x scale so circles look circular. */
  squareAxes: boolean;
  axes: AxesConfig;
  /**
   * What an angle means in this tab's expressions.
   *
   * Per tab rather than per application, because it is a property of the work:
   * a saved project that plots sin(x) over 0…360 has to keep meaning that when
   * somebody else opens it, and a global preference would make the same file
   * render two different curves on two different machines.
   *
   * Only the circular functions are affected, and only in the expression
   * language. Geometry's angle readouts, the optics angles and the rotation
   * sliders are in degrees because degrees are what those want, and they do not
   * consult this.
   */
  angleMode: AngleMode;
  /**
   * Put the x-axis ticks on angle boundaries — multiples of π in radian mode,
   * of 30°/45°/90° in degree mode.
   *
   * Separate from `angleMode` because it answers a different question. Radians
   * are the default everywhere and most plots in them are not trigonometric;
   * marking the axis of y = x² in multiples of π would be worse than useless.
   */
  angleTicks: boolean;
  statistics: StatisticsConfig;
  linalg: LinAlgConfig;
  monteCarlo: MonteCarloConfig;
  calculus: CalculusConfig;
  dynamics: DynamicsConfig;
  fields: FieldsConfig;
  fitting: FittingConfig;
  mechanics: MechanicsConfig;
  circuits: CircuitConfig;
  quantum: QuantumConfig;
  chemistry: ChemistryConfig;
  waves: WavesConfig;
  signals: SignalsConfig;
  optimisation: OptimisationConfig;
  reactions: ReactionsConfig;
  thermodynamics: ThermoConfig;
  magnets: MagnetsConfig;
  machines: MachinesConfig;
  rays: RaysConfig;
  forces: ForcesConfig;
  ripples: RipplesConfig;
  nuclear: NuclearConfig;
  heat: HeatConfig;
  geometry: GeometryConfig;
  algorithms: AlgorithmsConfig;
  numberTheory: NumberTheoryConfig;
  loan: LoanConfig;
}

export interface ProjectMeta {
  title: string;
  createdAt: string;
  modifiedAt: string;
  /** Free-text notes the user can attach to the whole project. */
  notes: string;
}

export interface ProjectFile {
  format: typeof PROJECT_FORMAT;
  version: number;
  app: { name: string; version: string };
  meta: ProjectMeta;
  activeTabId: string;
  tabs: TabState[];
  ui: {
    sidebarWidth: number;
    sidebarCollapsed: boolean;
  };
}

/** The palette expressions cycle through as they are added. */
export const SERIES_COLOURS = [
  '#8b7cf6',
  '#38bdf8',
  '#34d399',
  '#fbbf24',
  '#fb7185',
  '#f472b6',
  '#22d3ee',
  '#a3e635',
];
