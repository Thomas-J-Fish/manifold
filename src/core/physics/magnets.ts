/* Magnets, wires, coils and iron on a board.
 *
 * Everything here is made of one thing. A magnet with magnetisation M is
 * exactly equivalent to a current M × n flowing round its surface, a coil is a
 * current by construction, and a lump of iron is a magnet whose magnetisation
 * is whatever the rest of the board makes it. So the whole board is a list of
 * flat sheets of current going in and out of the page, plus the round wires,
 * and one formula gives the field of a sheet:
 *
 *   B = (μ₀K/2π) ∫ ẑ × r / r² ds,   A = −(μ₀K/4π) ∫ ln r² ds
 *
 * both of which come out in closed form. The same sheets give the forces, as
 * K × B summed along them, so what pushes two magnets apart is worked out from
 * the field that is drawn and not from a rule about poles.
 *
 * Field lines are the contours of A, the vector potential. Between neighbouring
 * contours there is always the same amount of flux, so where the lines crowd
 * together the field really is stronger, by exactly as much as they crowd.
 *
 * Iron is divided into cells, each uniformly magnetised, and every cell must
 * satisfy M = χH in the field of everything else and of the other cells. That
 * is a set of linear equations, solved once for each arrangement.
 *
 * What this is not: the board is a slice through pieces that carry on straight
 * down into it, so fields and forces fall away with distance a little more
 * slowly than those of real bar magnets, and iron here never saturates.
 *
 * Distances are in metres throughout; the board's own centimetres are converted
 * by `layOut`.
 */

import type { ValueSpec } from './circuit';
import { DenseSolver } from './linsolve';

export const MU0 = 4e-7 * Math.PI;

export type PieceKind = 'magnet' | 'wire' | 'coil' | 'iron' | 'earth' | 'compass';

export interface Piece {
  id: string;
  kind: PieceKind;
  /** Centre, in centimetres. */
  x: number;
  y: number;
  /** Anticlockwise from the x axis, in degrees. A magnet's north end leads. */
  angle: number;
  /** Free to slide left and right, as though on a straight track. */
  free: boolean;
  label: string;
  values: Record<string, number>;
}

export interface PieceSpec {
  kind: PieceKind;
  name: string;
  blurb: string;
  values: ValueSpec[];
  /** Has a direction, so turning it changes something. */
  turns: boolean;
  /** Can be let go. */
  slides: boolean;
}

const LENGTH = (over: Partial<ValueSpec>): ValueSpec => ({
  key: 'length',
  label: 'Length',
  unit: 'cm',
  default: 6,
  min: 1,
  max: 20,
  step: 0.5,
  ...over,
});
const WIDTH = (over: Partial<ValueSpec>): ValueSpec => ({
  key: 'width',
  label: 'Width',
  unit: 'cm',
  default: 1.6,
  min: 0.4,
  max: 10,
  step: 0.1,
  ...over,
});

export const PIECE_SPECS: PieceSpec[] = [
  {
    kind: 'magnet',
    name: 'Bar magnet',
    blurb: 'A permanent magnet: it makes its own field and keeps it. North is red.',
    turns: true,
    slides: true,
    values: [
      LENGTH({}),
      WIDTH({}),
      { key: 'strength', label: 'Strength', unit: 'mT', default: 400, min: 0, max: 1300, step: 10 },
    ],
  },
  {
    kind: 'iron',
    name: 'Iron',
    blurb: 'Unmagnetised until something else magnetises it, and unmagnetised again when that is taken away.',
    turns: true,
    slides: true,
    values: [LENGTH({ default: 4 }), WIDTH({})],
  },
  {
    kind: 'wire',
    name: 'Wire',
    blurb: 'A long straight wire seen end on. A dot is current coming towards you and a cross is current going away.',
    turns: false,
    slides: false,
    values: [{ key: 'current', label: 'Current', unit: 'A', default: 5, min: -50, max: 50, step: 0.5 }],
  },
  {
    kind: 'coil',
    name: 'Solenoid',
    blurb: 'A coil cut down its middle, so its wires are seen end on: towards you along one side and away along the other.',
    turns: true,
    slides: true,
    values: [
      LENGTH({ default: 8 }),
      WIDTH({ default: 3, min: 1 }),
      { key: 'turns', label: 'Turns', unit: '', default: 100, min: 1, max: 1000, step: 1 },
      { key: 'current', label: 'Current', unit: 'A', default: 2, min: -10, max: 10, step: 0.1 },
      {
        key: 'core',
        label: 'Iron core',
        unit: '',
        default: 0,
        min: 0,
        max: 1,
        step: 1,
        toggle: 'The coil magnetises the iron, and the two fields add.',
      },
    ],
  },
  {
    kind: 'earth',
    name: 'The Earth',
    blurb: 'Seen from the side, with a magnet’s field. A north pole is pulled north, so the magnetic pole up there is a south pole.',
    turns: true,
    slides: false,
    values: [{ key: 'width', label: 'Width', unit: 'cm', default: 5, min: 2, max: 14, step: 0.5 }],
  },
  {
    kind: 'compass',
    name: 'Compass',
    blurb: 'Its north end points the way the field does. Too small a magnet to disturb what it is measuring.',
    turns: false,
    slides: false,
    values: [],
  },
];

export const PIECE_BY_KIND = new Map(PIECE_SPECS.map((s) => [s.kind, s]));

export const pieceValues = (kind: PieceKind): Record<string, number> =>
  Object.fromEntries((PIECE_BY_KIND.get(kind)?.values ?? []).map((v) => [v.key, v.default]));

/** How much of each piece there is below the board, in metres. It turns a force
 * for each metre into a force. */
export const DEPTH = 0.02;
/** Soft iron. Anything from a few hundred up looks the same: how much a short
 * piece is magnetised is settled by its shape. */
export const PERMEABILITY = 1000;
export const WIRE_RADIUS = 0.002;
/** Horizontal field at the Earth's equator, about 30 µT. */
export const EARTH_EQUATOR = 30e-6;

/** Half-extents of a piece, in metres. */
export function halfSize(p: Piece): { l: number; w: number } {
  if (p.kind === 'wire') return { l: WIRE_RADIUS, w: WIRE_RADIUS };
  if (p.kind === 'compass') return { l: 0.007, w: 0.007 };
  if (p.kind === 'earth') return { l: p.values.width / 200, w: p.values.width / 200 };
  return { l: p.values.length / 200, w: p.values.width / 200 };
}

// ------------------------------------------------------------------ one sheet

/** A flat sheet of current out of the page, seen edge on: from (x, y) along
 * (c, s) for `length`, carrying `k` amps for each metre of it. */
export interface Sheet {
  x: number;
  y: number;
  c: number;
  s: number;
  length: number;
  k: number;
}

interface Wire {
  x: number;
  y: number;
  current: number;
  owner: number;
}

const sheetBetween = (x1: number, y1: number, x2: number, y2: number, k: number): Sheet => {
  const length = Math.hypot(x2 - x1, y2 - y1);
  return { x: x1, y: y1, c: (x2 - x1) / length, s: (y2 - y1) / length, length, k };
};

/** Adds the field of one sheet to `out`, with a strength of one. */
function sheetField(q: Sheet, x: number, y: number, out: { x: number; y: number }, times: number): void {
  const rx = x - q.x;
  const ry = y - q.y;
  const u = rx * q.c + ry * q.s;
  const v = -rx * q.s + ry * q.c;
  const e = u - q.length;
  const near = Math.max(1e-14, u * u + v * v);
  const far = Math.max(1e-14, e * e + v * v);
  const along = -Math.atan2(v * q.length, v * v + u * e);
  const across = 0.5 * Math.log(near / far);
  const scale = (times * q.k * MU0) / (2 * Math.PI);
  out.x += scale * (along * q.c - across * q.s);
  out.y += scale * (along * q.s + across * q.c);
}

const primitive = (t: number, v: number): number => {
  const r2 = t * t + v * v;
  if (r2 < 1e-20) return 0;
  return t * Math.log(r2) - 2 * t + (v === 0 ? 0 : 2 * v * Math.atan(t / v));
};

function sheetPotential(q: Sheet, x: number, y: number): number {
  const rx = x - q.x;
  const ry = y - q.y;
  const u = rx * q.c + ry * q.s;
  const v = -rx * q.s + ry * q.c;
  return ((-MU0 * q.k) / (4 * Math.PI)) * (primitive(q.length - u, v) - primitive(-u, v));
}

// ------------------------------------------------------------------ the board

export interface Board {
  pieces: Piece[];
  /** Each piece's own sheets. */
  sheets: Sheet[][];
  wires: Wire[];
  /** A field everywhere, in tesla. */
  uniform: { x: number; y: number };
}

interface Cells {
  owner: number;
  cx: number;
  cy: number;
  c: number;
  s: number;
  nx: number;
  ny: number;
  hx: number;
  hy: number;
  /** Where this block's unknowns start. */
  first: number;
}

/** The two long sides of a rectangle carrying +k and −k: a magnet or a coil. */
function sides(cx: number, cy: number, angle: number, l: number, w: number, k: number): Sheet[] {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const corner = (u: number, v: number): [number, number] => [cx + u * c - v * s, cy + u * s + v * c];
  const [ax, ay] = corner(-l, w);
  const [bx, by] = corner(l, w);
  const [px, py] = corner(-l, -w);
  const [qx, qy] = corner(l, -w);
  return [sheetBetween(ax, ay, bx, by, k), sheetBetween(px, py, qx, qy, -k)];
}

/** A round magnet: the surface current is M sin φ, taken as short flat sheets. */
function round(cx: number, cy: number, radius: number, angle: number, m: number): Sheet[] {
  const n = 48;
  const at = (i: number): [number, number] => [
    cx + radius * Math.cos((2 * Math.PI * i) / n),
    cy + radius * Math.sin((2 * Math.PI * i) / n),
  ];
  return Array.from({ length: n }, (_, i) => {
    const [x1, y1] = at(i);
    const [x2, y2] = at(i + 1);
    const phi = (2 * Math.PI * (i + 0.5)) / n;
    return sheetBetween(x1, y1, x2, y2, m * Math.sin(phi - angle));
  });
}

function cellsFor(owner: number, p: Piece, l: number, w: number, first: number): Cells {
  const long = Math.max(l, w);
  const short = Math.min(l, w);
  const fine = Math.max(2, Math.min(4, Math.round((6 * short) / long)));
  const coarse = Math.max(4, Math.min(12, Math.round((fine * long) / short)));
  const [nx, ny] = l >= w ? [coarse, fine] : [fine, coarse];
  const a = (p.angle * Math.PI) / 180;
  return { owner, cx: p.x / 100, cy: p.y / 100, c: Math.cos(a), s: Math.sin(a), nx, ny, hx: (2 * l) / nx, hy: (2 * w) / ny, first };
}

const cellAt = (b: Cells, i: number, j: number): [number, number] => {
  const u = (i + 0.5 - b.nx / 2) * b.hx;
  const v = (j + 0.5 - b.ny / 2) * b.hy;
  return [b.cx + u * b.c - v * b.s, b.cy + u * b.s + v * b.c];
};

/** The four sides of one cell, as sheets for a magnetisation of one along its
 * length and then of one across it. */
function cellSheets(b: Cells, i: number, j: number): [Sheet[], Sheet[]] {
  const at = (u: number, v: number): [number, number] => {
    const x = (u - b.nx / 2) * b.hx;
    const y = (v - b.ny / 2) * b.hy;
    return [b.cx + x * b.c - y * b.s, b.cy + x * b.s + y * b.c];
  };
  const [ax, ay] = at(i, j);
  const [bx, by] = at(i + 1, j);
  const [cx, cy] = at(i + 1, j + 1);
  const [dx, dy] = at(i, j + 1);
  return [
    [sheetBetween(dx, dy, cx, cy, 1), sheetBetween(ax, ay, bx, by, -1)],
    [sheetBetween(ax, ay, dx, dy, 1), sheetBetween(bx, by, cx, cy, -1)],
  ];
}

/** Turns the pieces into sheets of current, working out what the iron does. */
export function layOut(pieces: Piece[], uniform: { x: number; y: number } = { x: 0, y: 0 }): Board {
  const sheets: Sheet[][] = pieces.map(() => []);
  const wires: Wire[] = [];
  const blocks: Cells[] = [];
  let unknowns = 0;
  const addBlock = (owner: number, p: Piece, l: number, w: number) => {
    const block = cellsFor(owner, p, l, w, unknowns);
    blocks.push(block);
    unknowns += 2 * block.nx * block.ny;
  };

  pieces.forEach((p, i) => {
    const { l, w } = halfSize(p);
    const x = p.x / 100;
    const y = p.y / 100;
    const angle = (p.angle * Math.PI) / 180;
    switch (p.kind) {
      case 'magnet':
        sheets[i] = sides(x, y, angle, l, w, p.values.strength / 1000 / MU0);
        break;
      case 'coil':
        sheets[i] = sides(x, y, angle, l, w, (p.values.turns * p.values.current) / (2 * l));
        if (p.values.core >= 0.5) addBlock(i, p, l, w * CORE);
        break;
      case 'iron':
        addBlock(i, p, l, w);
        break;
      case 'earth':
        // A round magnet's field at its own equator is half of μ₀M.
        sheets[i] = round(x, y, l, angle + Math.PI, (2 * EARTH_EQUATOR) / MU0);
        break;
      case 'wire':
        wires.push({ x, y, current: p.values.current, owner: i });
        break;
      default:
        break;
    }
  });

  const board: Board = { pieces, sheets, wires, uniform };
  if (unknowns > 0) magnetise(board, blocks, unknowns);
  return board;
}

/** How much of a coil's width its core fills. */
export const CORE = 0.8;

function magnetise(board: Board, blocks: Cells[], n: number): void {
  const solver = new DenseSolver(n);
  const m = new Float64Array(n);
  const chi = PERMEABILITY - 1;
  solver.reset(n);

  for (const to of blocks) {
    for (let i = 0; i < to.nx; i++) {
      for (let j = 0; j < to.ny; j++) {
        const row = to.first + 2 * (i * to.ny + j);
        const [x, y] = cellAt(to, i, j);
        // What the magnets and currents do here, along the cell's own axes.
        const from = fieldAt(board, x, y);
        m[row] = (from.x * to.c + from.y * to.s) / MU0;
        m[row + 1] = (-from.x * to.s + from.y * to.c) / MU0;
        // M(1 + χ)/χ = B/μ₀, with the iron's own share of B moved across.
        solver.add(n, row, row, (1 + chi) / chi);
        solver.add(n, row + 1, row + 1, (1 + chi) / chi);
      }
    }
  }
  for (const by of blocks) {
    for (let i = 0; i < by.nx; i++) {
      for (let j = 0; j < by.ny; j++) {
        const column = by.first + 2 * (i * by.ny + j);
        cellSheets(by, i, j).forEach((pair, way) => {
          for (const to of blocks) {
            for (let a = 0; a < to.nx; a++) {
              for (let b = 0; b < to.ny; b++) {
                const row = to.first + 2 * (a * to.ny + b);
                const [x, y] = cellAt(to, a, b);
                const f = { x: 0, y: 0 };
                for (const q of pair) sheetField(q, x, y, f, 1 / MU0);
                solver.add(n, row, column + way, -(f.x * to.c + f.y * to.s));
                solver.add(n, row + 1, column + way, -(-f.x * to.s + f.y * to.c));
              }
            }
          }
        });
      }
    }
  }
  if (!solver.solveInPlace(n, m)) return;

  // Neighbouring cells share a side, so only the difference is left on it.
  for (const b of blocks) {
    const along = (i: number, j: number) => (i < 0 || j < 0 || i >= b.nx || j >= b.ny ? 0 : m[b.first + 2 * (i * b.ny + j)]);
    const across = (i: number, j: number) => (i < 0 || j < 0 || i >= b.nx || j >= b.ny ? 0 : m[b.first + 2 * (i * b.ny + j) + 1]);
    const at = (u: number, v: number): [number, number] => {
      const x = (u - b.nx / 2) * b.hx;
      const y = (v - b.ny / 2) * b.hy;
      return [b.cx + x * b.c - y * b.s, b.cy + x * b.s + y * b.c];
    };
    const put = (p: [number, number], q: [number, number], k: number) => {
      if (Math.abs(k) > 1e-9) board.sheets[b.owner].push(sheetBetween(p[0], p[1], q[0], q[1], k));
    };
    for (let i = 0; i < b.nx; i++) for (let j = 0; j <= b.ny; j++) put(at(i, j), at(i + 1, j), along(i, j - 1) - along(i, j));
    for (let i = 0; i <= b.nx; i++) for (let j = 0; j < b.ny; j++) put(at(i, j), at(i, j + 1), across(i, j) - across(i - 1, j));
  }
}

/** The field here, in tesla. `without` leaves out one piece, for the force on it. */
export function fieldAt(board: Board, x: number, y: number, without = -1): { x: number; y: number } {
  const out = { x: board.uniform.x, y: board.uniform.y };
  for (let i = 0; i < board.sheets.length; i++) {
    if (i === without) continue;
    for (const q of board.sheets[i]) sheetField(q, x, y, out, 1);
  }
  for (const w of board.wires) {
    if (w.owner === without) continue;
    const rx = x - w.x;
    const ry = y - w.y;
    // Inside the wire the field falls to nothing at the middle.
    const r2 = Math.max(rx * rx + ry * ry, WIRE_RADIUS * WIRE_RADIUS);
    const f = (MU0 * w.current) / (2 * Math.PI * r2);
    out.x -= f * ry;
    out.y += f * rx;
  }
  return out;
}

/** The vector potential, whose contours are the field lines. Webers per metre. */
export function potentialAt(board: Board, x: number, y: number): number {
  let a = board.uniform.x * y - board.uniform.y * x;
  for (const list of board.sheets) for (const q of list) a += sheetPotential(q, x, y);
  for (const w of board.wires) {
    const r2 = (x - w.x) ** 2 + (y - w.y) ** 2;
    const edge = WIRE_RADIUS * WIRE_RADIUS;
    const scale = (-MU0 * w.current) / (2 * Math.PI);
    a += scale * (r2 >= edge ? 0.5 * Math.log(r2) : 0.5 * Math.log(edge) + (r2 / edge - 1) / 2);
  }
  return a;
}

const GAUSS = [
  [-0.9602898564975363, 0.1012285362903763],
  [-0.7966664774136267, 0.2223810344533745],
  [-0.525532409916329, 0.3137066458778873],
  [-0.1834346424956498, 0.362683783378362],
  [0.1834346424956498, 0.362683783378362],
  [0.525532409916329, 0.3137066458778873],
  [0.7966664774136267, 0.2223810344533745],
  [0.9602898564975363, 0.1012285362903763],
];

export interface Push {
  x: number;
  y: number;
  /** Turning effect about the piece's own centre, in newton metres. */
  turn: number;
}

/** What everything else does to one piece, in newtons for `DEPTH` of it. */
export function forceOn(board: Board, index: number): Push {
  const p = board.pieces[index];
  const total: Push = { x: 0, y: 0, turn: 0 };
  const cx = p.x / 100;
  const cy = p.y / 100;
  const add = (x: number, y: number, amps: number) => {
    const b = fieldAt(board, x, y, index);
    const fx = -amps * b.y;
    const fy = amps * b.x;
    total.x += fx;
    total.y += fy;
    total.turn += (x - cx) * fy - (y - cy) * fx;
  };
  for (const q of board.sheets[index]) {
    for (const [at, weight] of GAUSS) {
      const s = ((at + 1) / 2) * q.length;
      add(q.x + s * q.c, q.y + s * q.s, (q.k * q.length * weight) / 2);
    }
  }
  for (const w of board.wires) if (w.owner === index) add(w.x, w.y, w.current);
  return { x: total.x * DEPTH, y: total.y * DEPTH, turn: total.turn * DEPTH };
}

// ------------------------------------------------------------------ letting go

/** Iron and magnets are about this heavy, in kilograms for each cubic metre. */
const DENSITY = 7000;
/** Sliding stops itself in about this long, in seconds. */
const DRAG_TIME = 0.12;
const STEP = 0.002;

export interface SlideRun {
  pieces: Piece[];
  uniform: { x: number; y: number };
  free: number[];
  /** x of each free piece at each step, in centimetres. */
  xs: number[][];
  speeds: number[];
  /** No free piece has anywhere left to go. */
  settled: boolean;
}

export const slideStep = STEP;

export function startSliding(pieces: Piece[], uniform = { x: 0, y: 0 }): SlideRun {
  const free = pieces.flatMap((p, i) => (p.free && PIECE_BY_KIND.get(p.kind)?.slides ? [i] : []));
  return { pieces, uniform, free, xs: [free.map((i) => pieces[i].x)], speeds: free.map(() => 0), settled: !free.length };
}

/** The pieces as they are at one step of the run. */
export function slidPieces(run: SlideRun, step: number): Piece[] {
  if (!run.free.length) return run.pieces;
  const row = run.xs[Math.min(step, run.xs.length - 1)];
  return run.pieces.map((p, i) => {
    const k = run.free.indexOf(i);
    return k < 0 ? p : { ...p, x: row[k] };
  });
}

const corners = (p: Piece): [number, number][] => {
  const { l, w } = halfSize(p);
  const a = (p.angle * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [
    [-l, -w],
    [l, -w],
    [l, w],
    [-l, w],
  ].map(([u, v]) => [p.x / 100 + u * c - v * s, p.y / 100 + u * s + v * c]);
};

/** Whether two pieces are in the same place, by looking along each of their sides. */
export function overlapping(a: Piece, b: Piece): boolean {
  if (a.kind === 'compass' || b.kind === 'compass') return false;
  const pa = corners(a);
  const pb = corners(b);
  for (const piece of [a, b]) {
    const angle = (piece.angle * Math.PI) / 180;
    for (const [ux, uy] of [
      [Math.cos(angle), Math.sin(angle)],
      [-Math.sin(angle), Math.cos(angle)],
    ]) {
      const range = (points: [number, number][]) => {
        const along = points.map(([x, y]) => x * ux + y * uy);
        return [Math.min(...along), Math.max(...along)];
      };
      const [a0, a1] = range(pa);
      const [b0, b1] = range(pb);
      if (a1 <= b0 + 1e-9 || b1 <= a0 + 1e-9) return false;
    }
  }
  return true;
}

/**
 * Carries the run on to `step`, for up to `budget` milliseconds. Real pieces
 * snap together in a few hundredths of a second, and so do these; the clock is
 * what slows it down enough to watch. A piece that reaches another stops there.
 */
export function slideTo(run: SlideRun, step: number, budget: number): boolean {
  const until = performance.now() + budget;
  while (run.xs.length <= step) {
    if (run.settled) {
      run.xs.push(run.xs[run.xs.length - 1]);
      continue;
    }
    const pieces = slidPieces(run, run.xs.length - 1);
    const board = layOut(pieces, run.uniform);
    const now = run.xs[run.xs.length - 1];
    const next = now.slice();
    let moving = false;
    run.free.forEach((index, k) => {
      const { l, w } = halfSize(pieces[index]);
      const mass = DENSITY * 4 * l * w * DEPTH;
      const pull = forceOn(board, index).x / mass;
      // Exact for a steady pull against a drag in proportion to the speed.
      const keep = Math.exp(-STEP / DRAG_TIME);
      const limit = pull * DRAG_TIME;
      const speed = limit + (run.speeds[k] - limit) * keep;
      next[k] = now[k] + 100 * (limit * STEP + (run.speeds[k] - limit) * DRAG_TIME * (1 - keep));
      run.speeds[k] = speed;
    });
    // Anything that would run into something stops where it was.
    const placed = pieces.map((p, i) => {
      const k = run.free.indexOf(i);
      return k < 0 ? p : { ...p, x: next[k] };
    });
    run.free.forEach((index, k) => {
      const blocked = placed.some((other, i) => i !== index && overlapping(placed[index], other));
      if (blocked) {
        next[k] = now[k];
        run.speeds[k] = 0;
        placed[index] = { ...placed[index], x: now[k] };
      }
      if (Math.abs(run.speeds[k]) > 1e-4) moving = true;
    });
    run.xs.push(next);
    if (!moving && run.xs.length > 20) run.settled = true;
    if (performance.now() > until) return run.xs.length > step;
  }
  return true;
}

// ------------------------------------------------------------------ dials

/** What a dial turns: one value of one piece, or where it is. */
export function pieceDial(pieces: Piece[], id: string): { spec: ValueSpec; value: number; piece: Piece; set: (v: number) => Piece[] } | null {
  const dot = id.lastIndexOf('.');
  const piece = pieces.find((p) => p.id === id.slice(0, dot));
  if (!piece) return null;
  const key = id.slice(dot + 1);
  const replace = (next: Piece) => pieces.map((p) => (p.id === piece.id ? next : p));
  if (key === 'x' || key === 'y') {
    return {
      spec: { key, label: key === 'x' ? 'Position' : 'Height', unit: 'cm', default: 0, min: -12, max: 12, step: 0.1 },
      value: piece[key],
      piece,
      set: (v) => replace({ ...piece, [key]: v }),
    };
  }
  if (key === 'angle') {
    return {
      spec: { key, label: 'Turned by', unit: '°', default: 0, min: -180, max: 180, step: 1 },
      value: piece.angle,
      piece,
      set: (v) => replace({ ...piece, angle: v }),
    };
  }
  const spec = PIECE_BY_KIND.get(piece.kind)?.values.find((v) => v.key === key);
  if (!spec) return null;
  return {
    spec,
    value: piece.values[key] ?? spec.default,
    piece,
    set: (v) => replace({ ...piece, values: { ...piece.values, [key]: v } }),
  };
}
